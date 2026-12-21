<?php

namespace App\Modules\Support\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Catalog;
use App\Modules\Support\Notifier;
use App\Modules\Support\RequestFlow;
use App\Modules\Tenancy\Models\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * DineFlow staff: review subscription requests. Approving issues an invoice and nothing more. The subscription changes only
 * when the invoice is paid (recorded under Payments) and staff then press Process.
 */
class RequestCenterController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = $this->base();
        foreach (['status', 'type'] as $field) {
            if ($value = $request->query($field)) {
                $q->where("r.$field", $value);
            }
        }
        if ($search = trim((string) $request->query('q', ''))) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $search).'%';
            $q->where(fn ($w) => $w->where('r.number', 'ilike', $like)->orWhere('t.name', 'ilike', $like));
        }
        $q->orderByRaw("case r.status when 'pending' then 0 when 'payment_confirmed' then 1 when 'clarification' then 2 when 'awaiting_payment' then 3 else 4 end")->orderByDesc('r.id');

        return response()->json(['data' => $q->limit(300)->get()->map(fn (stdClass $r) => $this->row($r))->all(),
            'counts' => DB::table('subscription_requests')->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n)->all()]);
    }

    public function show(string $id): JsonResponse
    {
        return response()->json(['data' => $this->detail($this->find($id))]);
    }

    /** Ask the restaurant a question. The request waits until they answer. */
    public function clarify(Request $request, string $id): JsonResponse
    {
        $r = $this->find($id);
        abort_unless(in_array($r->status, ['pending', 'clarification'], true), 422, 'This request is no longer waiting for a decision.');
        $data = $request->validate(['message' => ['required', 'string', 'min:3', 'max:1000']]);
        DB::transaction(function () use ($r, $data, $request) {
            DB::table('subscription_requests')->where('id', $r->id)->update(['status' => 'clarification', 'updated_at' => now()]);
            RequestFlow::event((int) $r->id, (int) $r->tenant_id, 'platform', $request->user()->name, 'clarification', $data['message']);
            Notifier::restaurant((int) $r->tenant_id, 'request_question', "DineFlow has a question about request {$r->number}", '/help/subscription');
        });
        Audit::record($request, 'subscription_request_clarification', Tenant::query()->find($r->tenant_id), ['number' => $r->number]);

        return response()->json(['data' => $this->detail($this->find($id))]);
    }

    public function approve(Request $request, string $id): JsonResponse
    {
        $r = $this->find($id);
        abort_unless(in_array($r->status, ['pending', 'clarification'], true), 422, 'This request is no longer waiting for a decision.');
        $data = $request->validate([
            'plan_id' => ['nullable', 'integer', Rule::exists('platform_plans', 'id')],
            'interval' => ['nullable', Rule::in(array_keys(Catalog::intervals()))],
            'price_minor' => ['nullable', 'integer', 'min:0', 'max:100000000000'],
            'credit_minor' => ['nullable', 'integer', 'min:0'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);
        $planId = (int) ($data['plan_id'] ?? $r->plan_id);
        $interval = $data['interval'] ?? $r->interval;
        if ($planId === 0 || $interval === null) {
            throw ValidationException::withMessages(['plan_id' => ['Choose the plan and billing period to approve.']]);
        }
        $plan = DB::table('platform_plans')->where('id', $planId)->where('is_active', true)->first();
        abort_if($plan === null, 422, 'That plan is not available.');
        $list = DB::table('platform_plan_prices')->where('plan_id', $planId)->where('interval', $interval)->value('amount_minor');
        $sub = DB::table('platform_subscriptions')->where('tenant_id', $r->tenant_id)->whereIn('status', Billing::LIVE)->first();
        $continues = $r->type === 'renewal' && $sub !== null && (int) $sub->plan_id === $planId && $sub->interval === $interval;
        // A renewal keeps what the restaurant pays today; anything else is the plan's price unless staff set one.
        $price = $data['price_minor'] ?? ($continues ? (int) $sub->price_minor : ($list === null ? null : (int) $list));
        if ($price === null) {
            throw ValidationException::withMessages(['price_minor' => ['This plan has no price for that period. Enter the price to charge.']]);
        }
        $credit = (int) ($data['credit_minor'] ?? 0);
        if ($credit > $price) {
            throw ValidationException::withMessages(['credit_minor' => ['The credit cannot be more than the price.']]);
        }
        $start = $continues ? CarbonImmutable::parse($sub->current_period_end, 'UTC') : CarbonImmutable::now('UTC');
        $end = Billing::periodEnd($start, $interval);
        $label = sprintf('%s (%s) %s to %s, %s request %s', $plan->name, $interval, $start->toDateString(), $end->toDateString(), strtolower(RequestFlow::LABELS[$r->type]), $r->number);
        $actor = $request->user()->name;

        DB::transaction(function () use ($r, $plan, $interval, $price, $credit, $start, $end, $label, $actor, $data, $continues, $sub) {
            $invoiceId = (new Billing)->issue((int) $r->tenant_id, 'subscription', [['description' => $label, 'qty' => 1, 'unit_minor' => $price]], $credit, $continues ? (int) $sub->id : null, $start, $end, $actor);
            abort_if($invoiceId === null, 422, 'That period already has an invoice.');
            $due = (int) DB::table('platform_invoices')->where('id', $invoiceId)->value('total_minor');
            DB::table('subscription_requests')->where('id', $r->id)->update([
                'plan_id' => $plan->id, 'plan_name' => $plan->name, 'interval' => $interval, 'invoice_id' => $invoiceId, 'approved_price_minor' => $price,
                'status' => $due === 0 ? 'payment_confirmed' : 'awaiting_payment', 'decided_by' => $actor, 'decided_at' => now(), 'decision_note' => $data['note'] ?? null, 'updated_at' => now(),
            ]);
            RequestFlow::event((int) $r->id, (int) $r->tenant_id, 'platform', $actor, 'approved', $data['note'] ?? null);
            if ($due === 0) {
                RequestFlow::event((int) $r->id, (int) $r->tenant_id, 'system', 'system', 'payment_confirmed', 'Nothing to pay.');
            }
            Notifier::restaurant((int) $r->tenant_id, 'request_approved', $due === 0
                ? "Request {$r->number} was approved. Nothing to pay."
                : "Request {$r->number} was approved. Pay the invoice and your plan will change.", '/help/subscription');
        });
        Audit::record($request, 'subscription_request_approved', Tenant::query()->find($r->tenant_id), ['number' => $r->number, 'plan' => $plan->name, 'interval' => $interval, 'price_minor' => $price, 'credit_minor' => $credit]);

        return response()->json(['data' => $this->detail($this->find($id))]);
    }

    public function reject(Request $request, string $id): JsonResponse
    {
        $r = $this->find($id);
        abort_unless(in_array($r->status, ['pending', 'clarification', 'awaiting_payment'], true), 422, 'This request can no longer be rejected.');
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:300']]);
        $actor = $request->user()->name;
        DB::transaction(function () use ($r, $data, $actor) {
            if ($r->invoice_id !== null) {
                abort_if(DB::table('platform_payments')->where('invoice_id', $r->invoice_id)->exists(), 422, 'A payment was already received. Refund it first, then reject.');
                DB::table('platform_invoices')->where('id', $r->invoice_id)->update(['status' => 'void', 'voided_at' => now(), 'void_reason' => 'Request rejected', 'updated_at' => now()]);
            }
            DB::table('subscription_requests')->where('id', $r->id)->update(['status' => 'rejected', 'decided_by' => $actor, 'decided_at' => now(), 'decision_note' => $data['reason'], 'updated_at' => now()]);
            RequestFlow::event((int) $r->id, (int) $r->tenant_id, 'platform', $actor, 'rejected', $data['reason']);
            Notifier::restaurant((int) $r->tenant_id, 'request_rejected', "Request {$r->number} was not approved", '/help/subscription');
        });
        Audit::record($request, 'subscription_request_rejected', Tenant::query()->find($r->tenant_id), ['number' => $r->number, 'reason' => $data['reason']]);

        return response()->json(['data' => $this->detail($this->find($id))]);
    }

    /** Applies the change. Refused until the invoice for it is paid. */
    public function process(Request $request, string $id): JsonResponse
    {
        $r = $this->find($id);
        abort_unless($r->status === 'payment_confirmed', 422, $r->status === 'awaiting_payment' ? 'The payment has not been confirmed yet. Record the payment on the invoice first.' : 'This request is not ready to process.');
        $type = DB::transaction(function () use ($r, $request) {
            $locked = DB::table('subscription_requests')->where('id', $r->id)->lockForUpdate()->first();
            abort_if($locked === null || $locked->status !== 'payment_confirmed', 422, 'This request was already processed.');

            return (new RequestFlow)->process($locked, $request->user()->name);
        });
        Audit::record($request, 'subscription_request_processed', Tenant::query()->find($r->tenant_id), ['number' => $r->number, 'change' => $type]);

        return response()->json(['data' => $this->detail($this->find($id))]);
    }

    private function base(): Builder
    {
        return DB::table('subscription_requests as r')->join('tenants as t', 't.id', '=', 'r.tenant_id')->select('r.*', 't.name as restaurant', 't.public_id as restaurant_id');
    }

    private function find(string $publicId): stdClass
    {
        $row = $this->base()->where('r.public_id', $publicId)->first();
        abort_if($row === null, 404);

        return $row;
    }

    /** @return array<string, mixed> */
    private function row(stdClass $r): array
    {
        return ['id' => $r->public_id, 'number' => $r->number, 'type' => $r->type, 'status' => $r->status, 'plan' => $r->plan_name, 'interval' => $r->interval,
            'restaurant' => $r->restaurant, 'restaurant_id' => $r->restaurant_id, 'approved_price_minor' => $r->approved_price_minor === null ? null : (int) $r->approved_price_minor,
            'created_at' => $r->created_at, 'decided_at' => $r->decided_at, 'processed_at' => $r->processed_at];
    }

    /** @return array<string, mixed> */
    private function detail(stdClass $r): array
    {
        $billing = new Billing;
        $invoice = $r->invoice_id === null ? null : DB::table('platform_invoices')->where('id', $r->invoice_id)->first();
        $sub = DB::table('platform_subscriptions')->where('tenant_id', $r->tenant_id)->whereIn('status', Billing::LIVE)->first();
        $owner = DB::table('users')->where('tenant_id', $r->tenant_id)->where('role', 'owner')->orderBy('id')->first(['name', 'email']);
        $plans = DB::table('platform_plans')->where('is_active', true)->orderBy('sort')->get(['id', 'name'])->map(fn (stdClass $p) => [
            'id' => (int) $p->id, 'name' => $p->name, 'prices' => DB::table('platform_plan_prices')->where('plan_id', $p->id)->pluck('amount_minor', 'interval')->map(fn ($v) => (int) $v)->all(),
        ])->all();

        return $this->row($r) + [
            'details' => $r->details, 'decision_note' => $r->decision_note, 'decided_by' => $r->decided_by, 'currency' => Billing::currency(),
            'owner' => $owner ? ['name' => $owner->name, 'email' => $owner->email] : null,
            'subscription' => $sub ? ['plan' => $sub->plan_name, 'interval' => $sub->interval, 'price_minor' => (int) $sub->price_minor, 'status' => $sub->status, 'period_end' => $sub->current_period_end] : null,
            'invoice' => $invoice ? ['id' => $invoice->public_id, 'number' => $invoice->number, 'status' => $invoice->status, 'total_minor' => (int) $invoice->total_minor,
                'balance_minor' => $billing->balance($invoice), 'period_start' => $invoice->period_start, 'period_end' => $invoice->period_end] : null,
            'plans' => $plans, 'can_process' => $r->status === 'payment_confirmed',
            'events' => DB::table('subscription_request_events')->where('request_id', $r->id)->orderBy('id')->get()->map(fn (stdClass $e) => [
                'side' => $e->side, 'actor' => $e->actor, 'type' => $e->type, 'body' => $e->body, 'at' => $e->created_at,
            ])->all(),
        ];
    }
}
