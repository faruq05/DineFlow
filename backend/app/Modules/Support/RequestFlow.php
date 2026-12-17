<?php

namespace App\Modules\Support;

use App\Modules\PlatformFinance\Billing;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * The subscription request workflow, in one place. A request never changes a subscription by itself:
 * approval issues an invoice, a recorded payment confirms it, and only then can staff process the change.
 */
class RequestFlow
{
    public const LABELS = ['renewal' => 'Renewal', 'upgrade' => 'Upgrade', 'downgrade' => 'Downgrade', 'custom' => 'Custom plan'];

    public static function event(int $requestId, int $tenantId, string $side, string $actor, string $type, ?string $body = null): void
    {
        DB::table('subscription_request_events')->insert([
            'request_id' => $requestId, 'tenant_id' => $tenantId, 'side' => $side, 'actor' => $actor, 'type' => $type, 'body' => $body, 'created_at' => now(),
        ]);
    }

    /**
     * Called when an invoice becomes fully paid. If a request is waiting on it, the payment is now confirmed.
     * Acts once: only a request still awaiting payment moves.
     */
    public function invoicePaid(int $invoiceId, ?string $actor): void
    {
        $req = DB::table('subscription_requests')->where('invoice_id', $invoiceId)->where('status', 'awaiting_payment')->lockForUpdate()->first();
        if ($req === null) {
            return;
        }
        DB::table('subscription_requests')->where('id', $req->id)->update(['status' => 'payment_confirmed', 'updated_at' => now()]);
        self::event((int) $req->id, (int) $req->tenant_id, 'system', $actor ?? 'system', 'payment_confirmed', 'Payment received and confirmed.');
        Notifier::platform('requests.manage', 'request_paid', "Payment confirmed for {$req->number}: ready to process", '/support/requests/'.$req->public_id, (int) $req->tenant_id);
        Notifier::restaurant((int) $req->tenant_id, 'request_paid', "We received your payment for request {$req->number}", '/help/subscription');
    }

    /**
     * Applies an approved, paid request. The invoice decides the period, so the books and the subscription always agree.
     *
     * @return string the history event type that was written
     */
    public function process(stdClass $req, string $actor): string
    {
        $billing = new Billing;
        $invoice = DB::table('platform_invoices')->where('id', $req->invoice_id)->first();
        abort_if($invoice === null || $invoice->status === 'void', 422, 'The invoice for this request is not valid.');
        abort_if($billing->balance($invoice) > 0, 422, 'The invoice is not fully paid yet. Record the payment first.');
        abort_unless($req->plan_id !== null && $req->interval !== null && $req->approved_price_minor !== null, 422, 'The request has no approved plan.');

        $plan = DB::table('platform_plans')->where('id', $req->plan_id)->first();
        $list = (int) (DB::table('platform_plan_prices')->where('plan_id', $req->plan_id)->where('interval', $req->interval)->value('amount_minor') ?? $req->approved_price_minor);
        $price = (int) $req->approved_price_minor;
        $start = CarbonImmutable::parse($invoice->period_start, 'UTC');
        $end = CarbonImmutable::parse($invoice->period_end, 'UTC');
        $now = now();
        $fields = [
            'plan_id' => $req->plan_id, 'plan_name' => $plan->name ?? $req->plan_name, 'interval' => $req->interval,
            'list_price_minor' => $list, 'discount_percent' => 0, 'custom_price_minor' => $price === $list ? null : $price, 'price_minor' => $price,
            'current_period_start' => $start, 'current_period_end' => $end, 'cancel_at_period_end' => false, 'cancel_reason' => null, 'status' => 'active', 'updated_at' => $now,
        ];

        $sub = DB::table('platform_subscriptions')->where('tenant_id', $req->tenant_id)->whereIn('status', Billing::LIVE)->lockForUpdate()->first();
        $type = ['renewal' => 'renewed', 'upgrade' => 'upgraded', 'downgrade' => 'downgraded', 'custom' => 'changed'][$req->type];
        $detail = ['request' => $req->number, 'invoice' => $invoice->number, 'plan' => $fields['plan_name'], 'interval' => $req->interval, 'price_minor' => $price,
            'period_start' => $start->toDateString(), 'period_end' => $end->toDateString()];
        if ($sub === null) {
            $subId = (int) DB::table('platform_subscriptions')->insertGetId($fields + [
                'tenant_id' => $req->tenant_id, 'currency' => Billing::currency(), 'started_at' => $now, 'created_at' => $now,
            ]);
            $type = 'created';
        } else {
            $subId = (int) $sub->id;
            $detail['from'] = ['plan' => $sub->plan_name, 'interval' => $sub->interval, 'price_minor' => (int) $sub->price_minor];
            DB::table('platform_subscriptions')->where('id', $subId)->update($fields);
        }
        // Link the invoice to the subscription unless that period already has one (the database allows one per period).
        $taken = DB::table('platform_invoices')->where('subscription_id', $subId)->where('kind', 'subscription')->where('period_start', $invoice->period_start)->where('status', '<>', 'void')->exists();
        if ($invoice->subscription_id === null && ! $taken) {
            DB::table('platform_invoices')->where('id', $invoice->id)->update(['subscription_id' => $subId, 'updated_at' => $now]);
        }
        $billing->event($subId, (int) $req->tenant_id, $type, $detail, $actor);
        $billing->recompute($subId);

        DB::table('subscription_requests')->where('id', $req->id)->update(['status' => 'completed', 'processed_at' => $now, 'updated_at' => $now]);
        self::event((int) $req->id, (int) $req->tenant_id, 'platform', $actor, 'processed', 'The subscription was updated.');
        Notifier::restaurant((int) $req->tenant_id, 'request_done', "Your subscription request {$req->number} is complete", '/help/subscription');

        return $type;
    }
}
