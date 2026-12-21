<?php

namespace App\Modules\Support\Http;

use App\Http\Controllers\Controller;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Catalog;
use App\Modules\Support\Models\SubscriptionRequest;
use App\Modules\Support\Notifier;
use App\Modules\Support\RequestFlow;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * The restaurant's subscription page and its requests (renewal, upgrade, downgrade, custom plan).
 * A request only asks. It never changes the subscription: DineFlow staff approve it, the invoice is paid, and staff process it.
 */
class HelpSubscriptionController extends Controller
{
    public function __construct(private TenantContext $context) {}

    /** The current plan, what it includes, its dates, invoices and history. */
    public function show(): JsonResponse
    {
        $tid = $this->context->requireId();
        $sub = $this->liveSubscription($tid) ?? DB::table('platform_subscriptions')->where('tenant_id', $tid)->orderByDesc('id')->first();
        $billing = new Billing;
        $plan = $sub ? $this->planRow((int) $sub->plan_id) : null;
        $invoices = DB::table('platform_invoices')->where('tenant_id', $tid)->where('status', '<>', 'void')->orderByDesc('id')->limit(24)->get()->map(fn (stdClass $i) => [
            'id' => $i->public_id, 'number' => $i->number, 'status' => $i->status, 'total_minor' => (int) $i->total_minor, 'balance_minor' => $billing->balance($i),
            'issued_at' => $i->issued_at, 'due_at' => $i->due_at, 'paid_at' => $i->paid_at, 'period_start' => $i->period_start, 'period_end' => $i->period_end,
        ])->all();
        $history = DB::table('platform_subscription_events')->where('tenant_id', $tid)->orderByDesc('id')->limit(40)->get()->map(function (stdClass $e) {
            $d = json_decode((string) $e->detail, true) ?: [];

            return ['type' => $e->type, 'plan' => $d['plan'] ?? ($d['to']['plan'] ?? null), 'price_minor' => $d['price_minor'] ?? ($d['to']['price_minor'] ?? null), 'at' => $e->created_at];
        })->all();
        $open = SubscriptionRequest::query()->whereIn('status', SubscriptionRequest::OPEN)->first();

        return response()->json(['data' => [
            'currency' => Billing::currency(),
            'subscription' => $sub ? [
                'plan' => $sub->plan_name, 'interval' => $sub->interval, 'status' => $sub->status, 'price_minor' => (int) $sub->price_minor,
                'monthly_minor' => Billing::monthly((int) $sub->price_minor, $sub->interval), 'started_at' => $sub->started_at,
                'period_start' => $sub->current_period_start, 'period_end' => $sub->current_period_end, 'cancel_at_period_end' => (bool) $sub->cancel_at_period_end,
            ] : null,
            'plan' => $plan, 'invoices' => $invoices, 'history' => $history,
            'open_request' => $open ? $this->summary($open) : null,
        ]]);
    }

    /** Plans a restaurant can ask for. */
    public function plans(): JsonResponse
    {
        $ids = DB::table('platform_plans')->where('is_active', true)->orderBy('sort')->orderBy('id')->pluck('id');

        return response()->json(['data' => $ids->map(fn ($id) => $this->planRow((int) $id))->all(), 'currency' => Billing::currency(),
            'catalog' => ['limits' => Catalog::limits(), 'features' => Catalog::features()]]);
    }

    public function index(): JsonResponse
    {
        return response()->json(['data' => SubscriptionRequest::query()->orderByDesc('id')->limit(50)->get()->map(fn (SubscriptionRequest $r) => $this->summary($r))->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        $tid = $this->context->requireId();
        $data = $request->validate([
            'type' => ['required', Rule::in(SubscriptionRequest::TYPES)],
            'plan_id' => ['nullable', 'integer', Rule::exists('platform_plans', 'id')],
            'interval' => ['nullable', Rule::in(array_keys(Catalog::intervals()))],
            'details' => ['nullable', 'string', 'max:2000'],
        ]);
        $type = $data['type'];
        if (SubscriptionRequest::query()->whereIn('status', SubscriptionRequest::OPEN)->exists()) {
            throw ValidationException::withMessages(['type' => ['You already have a request being handled. Wait for it to finish, or withdraw it first.']]);
        }
        $sub = $this->liveSubscription($tid);
        if ($type === 'custom' && mb_strlen(trim((string) ($data['details'] ?? ''))) < 10) {
            throw ValidationException::withMessages(['details' => ['Tell us what you need, in at least 10 characters.']]);
        }

        // What the request is for: renewal keeps the current plan; the others name a plan.
        $planId = $type === 'renewal' ? ($data['plan_id'] ?? $sub?->plan_id) : ($data['plan_id'] ?? null);
        $interval = $data['interval'] ?? $sub?->interval;
        if ($type !== 'custom' && ($planId === null || $interval === null)) {
            throw ValidationException::withMessages(['plan_id' => ['Choose a plan and a billing period.']]);
        }
        if (in_array($type, ['renewal', 'upgrade', 'downgrade'], true) && $sub === null && $type !== 'renewal') {
            throw ValidationException::withMessages(['type' => ['You have no active subscription to change.']]);
        }
        $plan = null;
        if ($planId !== null) {
            $plan = DB::table('platform_plans')->where('id', $planId)->where('is_active', true)->first();
            $found = $interval === null ? null : DB::table('platform_plan_prices')->where('plan_id', $planId)->where('interval', $interval)->value('amount_minor');
            $price = $found === null ? null : (int) $found;
            if ($plan === null || ($type !== 'custom' && $price === null)) {
                throw ValidationException::withMessages(['plan_id' => ['That plan is not available for that billing period.']]);
            }
            if ($sub !== null && in_array($type, ['upgrade', 'downgrade'], true)) {
                $now = Billing::monthly((int) $sub->price_minor, $sub->interval);
                $then = Billing::monthly((int) $price, (string) $interval);
                if ($type === 'upgrade' && $then <= $now) {
                    throw ValidationException::withMessages(['plan_id' => ['That plan costs no more than your current one. Choose Downgrade, or pick a larger plan.']]);
                }
                if ($type === 'downgrade' && $then >= $now) {
                    throw ValidationException::withMessages(['plan_id' => ['That plan costs no less than your current one. Choose Upgrade, or pick a smaller plan.']]);
                }
            }
        }
        $user = $request->user();

        $req = DB::transaction(function () use ($data, $type, $plan, $interval, $user) {
            $req = SubscriptionRequest::query()->create([
                'public_id' => (string) Str::ulid(), 'number' => Notifier::number('subscription_requests', 'R'), 'requested_by' => $user->id, 'type' => $type,
                'plan_id' => $plan?->id, 'plan_name' => $plan?->name, 'interval' => $interval, 'details' => $data['details'] ?? null, 'status' => 'pending',
            ]);
            RequestFlow::event($req->id, $req->tenant_id, 'restaurant', $user->name, 'submitted', $data['details'] ?? null);
            Notifier::platform('requests.view', 'request_new', sprintf('New %s request %s', strtolower(RequestFlow::LABELS[$type]), $req->number), '/support/requests/'.$req->public_id, $req->tenant_id);

            return $req;
        });

        return response()->json(['data' => $this->detail($req)], 201);
    }

    public function showRequest(string $id): JsonResponse
    {
        return response()->json(['data' => $this->detail($this->find($id))]);
    }

    /** The restaurant answers a question from DineFlow. */
    public function reply(Request $request, string $id): JsonResponse
    {
        $req = $this->find($id);
        abort_unless(in_array($req->status, ['pending', 'clarification'], true), 422, 'This request can no longer take a reply.');
        $data = $request->validate(['body' => ['required', 'string', 'min:1', 'max:2000']]);
        DB::transaction(function () use ($req, $data, $request) {
            RequestFlow::event($req->id, $req->tenant_id, 'restaurant', $request->user()->name, 'reply', $data['body']);
            $req->update(['status' => 'pending']);
            Notifier::platform('requests.view', 'request_reply', "Reply on request {$req->number}", '/support/requests/'.$req->public_id, $req->tenant_id);
        });

        return response()->json(['data' => $this->detail($req->refresh())]);
    }

    /** Withdraw a request before DineFlow has been paid. An unpaid invoice made for it is voided. */
    public function withdraw(Request $request, string $id): JsonResponse
    {
        $req = $this->find($id);
        abort_unless(in_array($req->status, ['pending', 'clarification', 'awaiting_payment'], true), 422, 'This request can no longer be withdrawn.');
        DB::transaction(function () use ($req, $request) {
            if ($req->invoice_id !== null) {
                $paid = (int) DB::table('platform_payments')->where('invoice_id', $req->invoice_id)->sum('amount_minor');
                abort_if($paid > 0, 422, 'A payment was already received for this request. Please contact DineFlow to withdraw it.');
                DB::table('platform_invoices')->where('id', $req->invoice_id)->update(['status' => 'void', 'voided_at' => now(), 'void_reason' => 'Request withdrawn by the restaurant', 'updated_at' => now()]);
            }
            $req->update(['status' => 'withdrawn']);
            RequestFlow::event($req->id, $req->tenant_id, 'restaurant', $request->user()->name, 'withdrawn');
            Notifier::platform('requests.view', 'request_withdrawn', "Request {$req->number} was withdrawn", '/support/requests/'.$req->public_id, $req->tenant_id);
        });

        return response()->json(['data' => $this->detail($req->refresh())]);
    }

    private function find(string $publicId): SubscriptionRequest
    {
        return SubscriptionRequest::query()->where('public_id', $publicId)->firstOrFail();
    }

    private function liveSubscription(int $tenantId): ?stdClass
    {
        return DB::table('platform_subscriptions')->where('tenant_id', $tenantId)->whereIn('status', Billing::LIVE)->first();
    }

    /** @return array<string, mixed> */
    private function planRow(int $id): array
    {
        $plan = DB::table('platform_plans')->where('id', $id)->first();
        abort_if($plan === null, 404);

        return ['id' => (int) $plan->id, 'name' => $plan->name, 'description' => $plan->description, 'features' => json_decode((string) $plan->features, true) ?? [],
            'prices' => DB::table('platform_plan_prices')->where('plan_id', $id)->pluck('amount_minor', 'interval')->map(fn ($v) => (int) $v)->all(),
            'limits' => DB::table('platform_plan_limits')->where('plan_id', $id)->pluck('value', 'key')->map(fn ($v) => $v === null ? null : (int) $v)->all()];
    }

    /** @return array<string, mixed> */
    private function summary(SubscriptionRequest $r): array
    {
        return ['id' => $r->public_id, 'number' => $r->number, 'type' => $r->type, 'plan' => $r->plan_name, 'interval' => $r->interval, 'status' => $r->status,
            'details' => $r->details, 'approved_price_minor' => $r->approved_price_minor, 'decision_note' => $r->decision_note, 'created_at' => $r->created_at, 'processed_at' => $r->processed_at];
    }

    /** @return array<string, mixed> */
    private function detail(SubscriptionRequest $r): array
    {
        $billing = new Billing;
        $invoice = $r->invoice_id === null ? null : DB::table('platform_invoices')->where('id', $r->invoice_id)->first();
        $events = DB::table('subscription_request_events')->where('request_id', $r->id)->orderBy('id')->get()->map(fn (stdClass $e) => [
            'side' => $e->side, 'actor' => $e->side === 'platform' ? 'DineFlow' : $e->actor, 'type' => $e->type, 'body' => $e->body, 'at' => $e->created_at,
        ])->all();

        return $this->summary($r) + [
            'invoice' => $invoice ? ['number' => $invoice->number, 'status' => $invoice->status, 'total_minor' => (int) $invoice->total_minor, 'balance_minor' => $billing->balance($invoice), 'due_at' => $invoice->due_at] : null,
            'events' => $events, 'currency' => Billing::currency(),
        ];
    }
}
