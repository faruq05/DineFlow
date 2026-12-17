<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Catalog;
use App\Modules\Tenancy\Models\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Assign, change, renew and cancel restaurant subscriptions. Every change is kept in the subscription's history. */
class SubscriptionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = DB::table('platform_subscriptions as s')->join('tenants as t', 't.id', '=', 's.tenant_id')
            ->select('s.*', 't.name as restaurant', 't.public_id as restaurant_id')->orderBy('s.current_period_end');
        if ($status = $request->query('status')) {
            $q->where('s.status', $status);
        }
        if ($plan = $request->query('plan_id')) {
            $q->where('s.plan_id', $plan);
        }
        if ($search = trim((string) $request->query('q', ''))) {
            $q->where('t.name', 'ilike', '%'.str_replace(['%', '_'], ['\%', '\_'], $search).'%');
        }

        return response()->json(['data' => $q->limit(500)->get()->map(fn (stdClass $s) => $this->row($s))->all()]);
    }

    /** One restaurant: its subscription, history and invoices. */
    public function forRestaurant(string $restaurant): JsonResponse
    {
        $tenant = Tenant::query()->where('public_id', $restaurant)->firstOrFail();
        $sub = DB::table('platform_subscriptions')->where('tenant_id', $tenant->id)->whereIn('status', Billing::LIVE)->first()
            ?? DB::table('platform_subscriptions')->where('tenant_id', $tenant->id)->orderByDesc('id')->first();
        $events = DB::table('platform_subscription_events')->where('tenant_id', $tenant->id)->orderByDesc('id')->limit(50)->get()
            ->map(fn (stdClass $e) => ['type' => $e->type, 'detail' => json_decode((string) $e->detail, true), 'actor' => $e->actor, 'at' => $e->created_at])->all();
        $billing = new Billing;
        $invoices = DB::table('platform_invoices')->where('tenant_id', $tenant->id)->orderByDesc('id')->limit(100)->get()->map(fn (stdClass $i) => [
            'id' => $i->public_id, 'number' => $i->number, 'kind' => $i->kind, 'status' => $i->status, 'total_minor' => (int) $i->total_minor,
            'balance_minor' => $billing->balance($i), 'issued_at' => $i->issued_at, 'due_at' => $i->due_at,
        ])->all();
        $paid = (int) DB::table('platform_payments')->where('tenant_id', $tenant->id)->sum('amount_minor');
        $refunded = (int) DB::table('platform_refunds as r')->join('platform_invoices as i', 'i.id', '=', 'r.invoice_id')->where('i.tenant_id', $tenant->id)->sum('r.amount_minor');
        $outstanding = (int) collect($invoices)->sum('balance_minor');

        return response()->json(['data' => [
            'subscription' => $sub ? $this->row($sub) : null, 'events' => $events, 'invoices' => $invoices, 'currency' => Billing::currency(),
            'totals' => ['collected_minor' => $paid - $refunded, 'outstanding_minor' => $outstanding],
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'restaurant' => ['required', 'string'],
            'plan_id' => ['required', 'integer', Rule::exists('platform_plans', 'id')],
            'interval' => ['required', Rule::in(array_keys(Catalog::intervals()))],
            'discount_percent' => ['sometimes', 'integer', 'min:0', 'max:100'],
            'custom_price_minor' => ['nullable', 'integer', 'min:1'],
        ]);
        $tenant = Tenant::query()->where('public_id', $data['restaurant'])->firstOrFail();
        if (DB::table('platform_subscriptions')->where('tenant_id', $tenant->id)->whereIn('status', Billing::LIVE)->exists()) {
            throw ValidationException::withMessages(['restaurant' => ['This restaurant already has a subscription. Change or cancel it instead.']]);
        }
        $plan = $this->plan((int) $data['plan_id'], $data['interval']);
        $billing = new Billing;
        $actor = $request->user()->name;

        $id = DB::transaction(function () use ($data, $tenant, $plan, $billing, $actor) {
            $now = CarbonImmutable::now('UTC');
            $discount = (int) ($data['discount_percent'] ?? 0);
            $custom = $data['custom_price_minor'] ?? null;
            $end = Billing::periodEnd($now, $data['interval']);
            $id = DB::table('platform_subscriptions')->insertGetId([
                'tenant_id' => $tenant->id, 'plan_id' => $plan['id'], 'plan_name' => $plan['name'], 'interval' => $data['interval'], 'currency' => Billing::currency(),
                'list_price_minor' => $plan['price'], 'discount_percent' => $discount, 'custom_price_minor' => $custom,
                'price_minor' => Billing::periodPrice($plan['price'], $discount, $custom), 'status' => 'active', 'started_at' => $now,
                'current_period_start' => $now, 'current_period_end' => $end, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $sub = DB::table('platform_subscriptions')->where('id', $id)->first();
            $unit = $custom !== null ? (int) $sub->price_minor : $plan['price'];
            $billing->issue($tenant->id, 'subscription', [['description' => "{$plan['name']} ({$data['interval']}) {$now->toDateString()} to {$end->toDateString()}", 'qty' => 1, 'unit_minor' => $unit]],
                $custom !== null ? 0 : $unit - (int) $sub->price_minor, $id, $now, $end, $actor);
            $billing->event($id, $tenant->id, 'created', ['plan' => $plan['name'], 'interval' => $data['interval'], 'price_minor' => (int) $sub->price_minor], $actor);

            return $id;
        });
        Audit::record($request, 'subscription_created', $tenant, ['plan' => $plan['name'], 'interval' => $data['interval']]);

        return response()->json(['data' => $this->row($this->find($id))], 201);
    }

    /** Change plan, interval, discount or custom price. The new price starts with the next invoice; the plan's limits apply at once. */
    public function change(Request $request, string $subscription): JsonResponse
    {
        $sub = $this->live($subscription);
        $data = $request->validate([
            'plan_id' => ['sometimes', 'integer', Rule::exists('platform_plans', 'id')],
            'interval' => ['sometimes', Rule::in(array_keys(Catalog::intervals()))],
            'discount_percent' => ['sometimes', 'integer', 'min:0', 'max:100'],
            'custom_price_minor' => ['nullable', 'integer', 'min:1'],
        ]);
        $planId = (int) ($data['plan_id'] ?? $sub->plan_id);
        $interval = $data['interval'] ?? $sub->interval;
        $discount = (int) ($data['discount_percent'] ?? $sub->discount_percent);
        $custom = array_key_exists('custom_price_minor', $data) ? $data['custom_price_minor'] : ($sub->custom_price_minor === null ? null : (int) $sub->custom_price_minor);
        $plan = $this->plan($planId, $interval);
        $price = Billing::periodPrice($plan['price'], $discount, $custom);
        $oldMonthly = Billing::monthly((int) $sub->price_minor, $sub->interval);
        $newMonthly = Billing::monthly($price, $interval);
        $type = $planId !== (int) $sub->plan_id ? ($newMonthly >= $oldMonthly ? 'upgraded' : 'downgraded') : 'changed';

        DB::table('platform_subscriptions')->where('id', $sub->id)->update([
            'plan_id' => $planId, 'plan_name' => $plan['name'], 'interval' => $interval, 'list_price_minor' => $plan['price'],
            'discount_percent' => $discount, 'custom_price_minor' => $custom, 'price_minor' => $price, 'updated_at' => now(),
        ]);
        (new Billing)->event((int) $sub->id, (int) $sub->tenant_id, $type, [
            'from' => ['plan' => $sub->plan_name, 'interval' => $sub->interval, 'price_minor' => (int) $sub->price_minor],
            'to' => ['plan' => $plan['name'], 'interval' => $interval, 'price_minor' => $price],
        ], $request->user()->name);
        Audit::record($request, 'subscription_'.$type, Tenant::query()->find($sub->tenant_id), ['plan' => $plan['name']]);

        return response()->json(['data' => $this->row($this->find((int) $sub->id))]);
    }

    /** Bill the next period now (early renewal). The period can only be billed once. */
    public function renew(Request $request, string $subscription): JsonResponse
    {
        $sub = $this->live($subscription);
        abort_if($sub->cancel_at_period_end, 422, 'This subscription is set to end. Undo that first.');
        $ok = DB::transaction(fn () => (new Billing)->renew($sub, $request->user()->name));
        abort_unless($ok, 422, 'The next period already has an invoice.');
        Audit::record($request, 'subscription_renewed', Tenant::query()->find($sub->tenant_id), []);

        return response()->json(['data' => $this->row($this->find((int) $sub->id))]);
    }

    public function cancel(Request $request, string $subscription): JsonResponse
    {
        $sub = $this->live($subscription);
        $data = $request->validate(['immediately' => ['sometimes', 'boolean'], 'reason' => ['required', 'string', 'max:200']]);
        $now = now();
        $billing = new Billing;
        if ($data['immediately'] ?? false) {
            DB::table('platform_subscriptions')->where('id', $sub->id)->update(['status' => 'canceled', 'canceled_at' => $now, 'cancel_reason' => $data['reason'], 'updated_at' => $now]);
            $billing->event((int) $sub->id, (int) $sub->tenant_id, 'canceled', ['reason' => $data['reason'], 'immediately' => true], $request->user()->name);
        } else {
            DB::table('platform_subscriptions')->where('id', $sub->id)->update(['cancel_at_period_end' => true, 'cancel_reason' => $data['reason'], 'updated_at' => $now]);
            $billing->event((int) $sub->id, (int) $sub->tenant_id, 'cancel_scheduled', ['reason' => $data['reason'], 'ends' => $sub->current_period_end], $request->user()->name);
        }
        Audit::record($request, 'subscription_canceled', Tenant::query()->find($sub->tenant_id), ['reason' => $data['reason']]);

        return response()->json(['data' => $this->row($this->find((int) $sub->id))]);
    }

    public function resume(Request $request, string $subscription): JsonResponse
    {
        $sub = $this->live($subscription);
        abort_unless($sub->cancel_at_period_end, 422, 'This subscription is not set to end.');
        DB::table('platform_subscriptions')->where('id', $sub->id)->update(['cancel_at_period_end' => false, 'cancel_reason' => null, 'updated_at' => now()]);
        (new Billing)->event((int) $sub->id, (int) $sub->tenant_id, 'cancel_undone', [], $request->user()->name);

        return response()->json(['data' => $this->row($this->find((int) $sub->id))]);
    }

    private function find(int $id): stdClass
    {
        $row = DB::table('platform_subscriptions as s')->join('tenants as t', 't.id', '=', 's.tenant_id')
            ->select('s.*', 't.name as restaurant', 't.public_id as restaurant_id')->where('s.id', $id)->first();
        abort_if($row === null, 404);

        return $row;
    }

    private function live(string $id): stdClass
    {
        $sub = DB::table('platform_subscriptions')->where('id', $id)->first();
        abort_if($sub === null, 404);
        abort_unless(in_array($sub->status, Billing::LIVE, true), 422, 'This subscription has ended.');

        return $sub;
    }

    /** @return array{id: int, name: string, price: int} */
    private function plan(int $id, string $interval): array
    {
        $plan = DB::table('platform_plans')->where('id', $id)->first();
        abort_if($plan === null || ! $plan->is_active, 422, 'That plan is not available.');
        $price = DB::table('platform_plan_prices')->where('plan_id', $id)->where('interval', $interval)->value('amount_minor');
        abort_if($price === null, 422, "That plan has no $interval price.");

        return ['id' => (int) $plan->id, 'name' => (string) $plan->name, 'price' => (int) $price];
    }

    /** @return array<string, mixed> */
    private function row(stdClass $s): array
    {
        return [
            'id' => (int) $s->id, 'restaurant' => $s->restaurant ?? null, 'restaurant_id' => $s->restaurant_id ?? null, 'plan_id' => (int) $s->plan_id, 'plan' => $s->plan_name,
            'interval' => $s->interval, 'status' => $s->status, 'list_price_minor' => (int) $s->list_price_minor, 'discount_percent' => (int) $s->discount_percent,
            'custom_price_minor' => $s->custom_price_minor === null ? null : (int) $s->custom_price_minor, 'price_minor' => (int) $s->price_minor,
            'monthly_minor' => Billing::monthly((int) $s->price_minor, $s->interval), 'currency' => $s->currency,
            'started_at' => $s->started_at, 'period_start' => $s->current_period_start, 'period_end' => $s->current_period_end,
            'cancel_at_period_end' => (bool) $s->cancel_at_period_end, 'canceled_at' => $s->canceled_at, 'cancel_reason' => $s->cancel_reason,
        ];
    }
}
