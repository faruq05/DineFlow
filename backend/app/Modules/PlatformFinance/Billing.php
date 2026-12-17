<?php

namespace App\Modules\PlatformFinance;

use App\Modules\Support\RequestFlow;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * The rules for DineFlow's own billing, in one place. Everything is integer minor units in the platform currency.
 * Revenue is never counted twice: a subscription period has at most one live invoice (enforced by the database).
 */
class Billing
{
    public const LIVE = ['trialing', 'active', 'past_due'];

    public static function currency(): string
    {
        return strtoupper((string) config('dineflow.platform_currency', 'BDT'));
    }

    public static function dueDays(): int
    {
        return (int) config('dineflow.invoice_due_days', 7);
    }

    /** Price per period after the discount, unless a custom price is set. */
    public static function periodPrice(int $listMinor, int $discountPercent, ?int $customMinor): int
    {
        return $customMinor ?? (int) round($listMinor * (100 - $discountPercent) / 100);
    }

    /** Monthly recurring revenue of one subscription: price per period spread over its months. */
    public static function monthly(int $priceMinor, string $interval): int
    {
        return (int) round($priceMinor / (Catalog::intervals()[$interval] ?? 1));
    }

    public static function periodEnd(CarbonImmutable $start, string $interval): CarbonImmutable
    {
        return $start->addMonthsNoOverflow(Catalog::intervals()[$interval] ?? 1);
    }

    /** Next invoice number, e.g. INV-2026-00007. Serialised so two requests never share one. */
    public function nextNumber(): string
    {
        DB::select('select pg_advisory_xact_lock(?)', [7001]);
        $year = now()->format('Y');
        $count = DB::table('platform_invoices')->where('number', 'like', "INV-$year-%")->count();

        return sprintf('INV-%s-%05d', $year, $count + 1);
    }

    /**
     * Issues an invoice. Returns its id, or null when this subscription period already has one.
     *
     * @param  list<array{description: string, qty: int, unit_minor: int}>  $lines
     */
    public function issue(int $tenantId, string $kind, array $lines, int $discountMinor, ?int $subscriptionId, ?CarbonImmutable $periodStart, ?CarbonImmutable $periodEnd, string $actor): ?int
    {
        $tenant = DB::table('tenants')->where('id', $tenantId)->first(['name', 'public_id']);
        $owner = DB::table('users')->where('tenant_id', $tenantId)->where('role', 'owner')->orderBy('id')->first(['name', 'email']);
        $items = array_map(fn (array $l) => $l + ['total_minor' => $l['qty'] * $l['unit_minor']], $lines);
        $subtotal = array_sum(array_column($items, 'total_minor'));
        $total = max(0, $subtotal - $discountMinor);
        $now = CarbonImmutable::now('UTC');

        if ($subscriptionId !== null && $periodStart !== null) {
            $exists = DB::table('platform_invoices')->where('subscription_id', $subscriptionId)->where('kind', 'subscription')
                ->where('period_start', $periodStart)->where('status', '<>', 'void')->exists();
            if ($exists) {
                return null;
            }
        }

        return DB::table('platform_invoices')->insertGetId([
            'public_id' => (string) Str::ulid(),
            'number' => $this->nextNumber(),
            'tenant_id' => $tenantId,
            'subscription_id' => $subscriptionId,
            'kind' => $kind,
            'status' => $total === 0 ? 'paid' : 'open',
            'currency' => self::currency(),
            'subtotal_minor' => $subtotal,
            'discount_minor' => $discountMinor,
            'tax_minor' => 0,
            'total_minor' => $total,
            'lines' => json_encode($items),
            'customer' => json_encode(['restaurant' => $tenant?->name, 'restaurant_id' => $tenant?->public_id, 'owner' => $owner?->name, 'email' => $owner?->email]),
            'period_start' => $periodStart,
            'period_end' => $periodEnd,
            'issued_at' => $now,
            'due_at' => $now->addDays(self::dueDays()),
            'paid_at' => $total === 0 ? $now : null,
            'created_by' => $actor,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public function received(int $invoiceId): int
    {
        return (int) DB::table('platform_payments')->where('invoice_id', $invoiceId)->sum('amount_minor');
    }

    public function refunded(int $invoiceId): int
    {
        return (int) DB::table('platform_refunds')->where('invoice_id', $invoiceId)->sum('amount_minor');
    }

    /** What the customer still owes. Refunds do not reopen an invoice: they are tracked as cash going back out. */
    public function balance(stdClass $invoice): int
    {
        return $invoice->status === 'void' ? 0 : max(0, (int) $invoice->total_minor - $this->received((int) $invoice->id));
    }

    public function settle(int $invoiceId, ?string $actor = null): void
    {
        $invoice = DB::table('platform_invoices')->where('id', $invoiceId)->first();
        if ($invoice === null || $invoice->status === 'void') {
            return;
        }
        $paid = $this->received($invoiceId) >= (int) $invoice->total_minor;
        DB::table('platform_invoices')->where('id', $invoiceId)->update([
            'status' => $paid ? 'paid' : 'open',
            'paid_at' => $paid ? ($invoice->paid_at ?? now()) : null,
            'updated_at' => now(),
        ]);
        if ($paid && $invoice->subscription_id !== null) {
            $this->recompute((int) $invoice->subscription_id);
        }
        if ($paid) {
            // A subscription request waiting on this invoice now has its payment confirmed. It is not applied until staff process it.
            (new RequestFlow)->invoicePaid($invoiceId, $actor);
        }
    }

    /** A live subscription is past due while it has an open invoice that is overdue, and active otherwise. */
    public function recompute(int $subscriptionId): void
    {
        $sub = DB::table('platform_subscriptions')->where('id', $subscriptionId)->first();
        if ($sub === null || ! in_array($sub->status, ['active', 'past_due'], true)) {
            return;
        }
        $overdue = DB::table('platform_invoices')->where('subscription_id', $subscriptionId)->where('status', 'open')->where('due_at', '<', now())->exists();
        $status = $overdue ? 'past_due' : 'active';
        if ($status !== $sub->status) {
            DB::table('platform_subscriptions')->where('id', $subscriptionId)->update(['status' => $status, 'updated_at' => now()]);
            $this->event($subscriptionId, (int) $sub->tenant_id, $overdue ? 'past_due' : 'recovered', [], 'system');
        }
    }

    /** @param  array<string, mixed>  $detail */
    public function event(int $subscriptionId, int $tenantId, string $type, array $detail, ?string $actor): void
    {
        DB::table('platform_subscription_events')->insert([
            'subscription_id' => $subscriptionId, 'tenant_id' => $tenantId, 'type' => $type,
            'detail' => $detail ? json_encode($detail) : null, 'actor' => $actor, 'created_at' => now(),
        ]);
    }

    /**
     * The daily cycle: bills each live subscription whose period ended, ends the ones set to cancel,
     * and marks overdue ones past due. Safe to run any number of times.
     *
     * @return array{renewed: int, ended: int, past_due: int}
     */
    public function runCycle(): array
    {
        $out = ['renewed' => 0, 'ended' => 0, 'past_due' => 0];
        $now = CarbonImmutable::now('UTC');
        $due = DB::table('platform_subscriptions')->whereIn('status', ['trialing', 'active', 'past_due'])->where('current_period_end', '<=', $now)->get();
        foreach ($due as $sub) {
            DB::transaction(function () use ($sub, $now, &$out) {
                if ($sub->cancel_at_period_end) {
                    DB::table('platform_subscriptions')->where('id', $sub->id)->update(['status' => 'canceled', 'canceled_at' => $now, 'updated_at' => $now]);
                    $this->event((int) $sub->id, (int) $sub->tenant_id, 'canceled', ['at_period_end' => true], 'system');
                    $out['ended']++;

                    return;
                }
                if ($this->renew($sub, 'system')) {
                    $out['renewed']++;
                }
            });
        }
        foreach (DB::table('platform_subscriptions')->whereIn('status', ['active', 'past_due'])->pluck('id') as $id) {
            $before = DB::table('platform_subscriptions')->where('id', $id)->value('status');
            $this->recompute((int) $id);
            if ($before === 'active' && DB::table('platform_subscriptions')->where('id', $id)->value('status') === 'past_due') {
                $out['past_due']++;
            }
        }

        return $out;
    }

    /** Bills the next period and moves the subscription into it. Returns false if that period already had an invoice. */
    public function renew(stdClass $sub, string $actor): bool
    {
        $start = CarbonImmutable::parse($sub->current_period_end, 'UTC');
        $end = self::periodEnd($start, $sub->interval);
        $label = "{$sub->plan_name} ({$sub->interval}) {$start->toDateString()} to {$end->toDateString()}";
        // A custom price is billed as is; otherwise the list price is shown with the discount taken off.
        $custom = $sub->custom_price_minor !== null;
        $unit = $custom ? (int) $sub->price_minor : (int) $sub->list_price_minor;
        $id = $this->issue((int) $sub->tenant_id, 'subscription', [['description' => $label, 'qty' => 1, 'unit_minor' => $unit]], $custom ? 0 : $unit - (int) $sub->price_minor,
            (int) $sub->id, $start, $end, $actor);
        if ($id === null) {
            return false;
        }
        DB::table('platform_subscriptions')->where('id', $sub->id)->update([
            'status' => $sub->status === 'trialing' ? 'active' : $sub->status, 'current_period_start' => $start, 'current_period_end' => $end, 'updated_at' => now(),
        ]);
        $this->event((int) $sub->id, (int) $sub->tenant_id, 'renewed', ['invoice_id' => $id, 'period_start' => $start->toDateString(), 'period_end' => $end->toDateString()], $actor);

        return true;
    }
}
