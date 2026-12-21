<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Books;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Invoices, payments and refunds. Records are never edited: a mistake is voided or refunded, with a reason. */
class InvoiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = DB::table('platform_invoices as i')->join('tenants as t', 't.id', '=', 'i.tenant_id')->select('i.*', 't.name as restaurant', 't.public_id as restaurant_id')->orderByDesc('i.id');
        if ($status = $request->query('status')) {
            $q->where('i.status', $status);
        }
        if ($kind = $request->query('kind')) {
            $q->where('i.kind', $kind);
        }
        if ($rid = $request->query('restaurant')) {
            $q->where('t.public_id', $rid);
        }
        if ($request->boolean('overdue')) {
            $q->where('i.status', 'open')->where('i.due_at', '<', now());
        }
        if ($from = $request->query('from')) {
            $q->where('i.issued_at', '>=', $from);
        }
        if ($to = $request->query('to')) {
            $q->where('i.issued_at', '<', date('Y-m-d', strtotime($to.' +1 day')));
        }
        if ($search = trim((string) $request->query('q', ''))) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $search).'%';
            $q->where(fn ($w) => $w->where('i.number', 'ilike', $like)->orWhere('t.name', 'ilike', $like));
        }
        $billing = new Billing;

        return response()->json(['data' => $q->limit(500)->get()->map(fn (stdClass $i) => $this->summary($i, $billing))->all(), 'currency' => Billing::currency()]);
    }

    public function show(string $invoice): JsonResponse
    {
        $row = $this->find($invoice);
        $billing = new Billing;
        $payments = DB::table('platform_payments')->where('invoice_id', $row->id)->orderBy('id')->get()->map(function (stdClass $p) {
            $refunded = (int) DB::table('platform_refunds')->where('payment_id', $p->id)->sum('amount_minor');

            return ['id' => $p->public_id, 'amount_minor' => (int) $p->amount_minor, 'refunded_minor' => $refunded, 'method' => $p->method, 'reference' => $p->reference,
                'received_at' => $p->received_at, 'recorded_by' => $p->recorded_by, 'is_test' => (bool) $p->is_test];
        })->all();
        $refunds = DB::table('platform_refunds')->where('invoice_id', $row->id)->orderBy('id')->get()
            ->map(fn (stdClass $r) => ['amount_minor' => (int) $r->amount_minor, 'reason' => $r->reason, 'refunded_at' => $r->refunded_at, 'recorded_by' => $r->recorded_by])->all();

        return response()->json(['data' => $this->summary($row, $billing) + [
            'lines' => json_decode((string) $row->lines, true), 'customer' => json_decode((string) $row->customer, true), 'subtotal_minor' => (int) $row->subtotal_minor,
            'discount_minor' => (int) $row->discount_minor, 'tax_minor' => (int) $row->tax_minor, 'period_start' => $row->period_start, 'period_end' => $row->period_end,
            'paid_at' => $row->paid_at, 'voided_at' => $row->voided_at, 'void_reason' => $row->void_reason, 'created_by' => $row->created_by,
            'payments' => $payments, 'refunds' => $refunds,
        ]]);
    }

    /** One-off charges: setup and onboarding, add-on features, usage, other. Subscription invoices come from subscriptions only. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'restaurant' => ['required', 'string'],
            'kind' => ['required', Rule::in(['setup', 'addon', 'usage', 'other'])],
            'lines' => ['required', 'array', 'min:1', 'max:20'],
            'lines.*.description' => ['required', 'string', 'max:160'],
            'lines.*.qty' => ['required', 'integer', 'min:1', 'max:100000'],
            'lines.*.unit_minor' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'discount_minor' => ['sometimes', 'integer', 'min:0'],
        ]);
        $tenant = Tenant::query()->where('public_id', $data['restaurant'])->firstOrFail();
        $subtotal = array_sum(array_map(fn (array $l) => $l['qty'] * $l['unit_minor'], $data['lines']));
        if (($data['discount_minor'] ?? 0) > $subtotal) {
            throw ValidationException::withMessages(['discount_minor' => ['The discount cannot be more than the invoice total.']]);
        }
        $id = DB::transaction(fn () => (new Billing)->issue($tenant->id, $data['kind'], $data['lines'], (int) ($data['discount_minor'] ?? 0), null, null, null, $request->user()->name));
        Audit::record($request, 'invoice_issued', $tenant, ['kind' => $data['kind'], 'total_minor' => $subtotal - (int) ($data['discount_minor'] ?? 0)]);

        return response()->json(['data' => $this->summary($this->findById((int) $id), new Billing)], 201);
    }

    public function void(Request $request, string $invoice): JsonResponse
    {
        $row = $this->find($invoice);
        $data = $request->validate(['reason' => ['required', 'string', 'max:200']]);
        abort_if($row->status === 'void', 422, 'This invoice is already void.');
        abort_if(DB::table('platform_payments')->where('invoice_id', $row->id)->exists(), 422, 'This invoice has payments. Refund them first, or keep the invoice.');
        DB::table('platform_invoices')->where('id', $row->id)->update(['status' => 'void', 'voided_at' => now(), 'void_reason' => $data['reason'], 'updated_at' => now()]);
        Audit::record($request, 'invoice_voided', Tenant::query()->find($row->tenant_id), ['number' => $row->number, 'reason' => $data['reason']]);
        if ($row->subscription_id !== null) {
            (new Billing)->recompute((int) $row->subscription_id);
        }

        return response()->json(['data' => $this->summary($this->findById((int) $row->id), new Billing)]);
    }

    public function pay(Request $request, string $invoice): JsonResponse
    {
        $row = $this->find($invoice);
        $data = $request->validate([
            'amount_minor' => ['required', 'integer', 'min:1'],
            'method' => ['required', Rule::in(['cash', 'bank', 'mfs'])],
            'account_id' => ['nullable', 'integer', Rule::exists('platform_accounts', 'id')],
            'reference' => ['nullable', 'string', 'max:120'],
            'received_on' => ['nullable', 'date', 'before_or_equal:today'],
        ]);
        $billing = new Billing;
        // Once the company has accounts, every payment must land in one, or the books would never add up.
        if (empty($data['account_id']) && DB::table('platform_accounts')->where('is_active', true)->exists()) {
            throw ValidationException::withMessages(['account_id' => ['Choose the account that received the money.']]);
        }
        DB::transaction(function () use ($row, $data, $billing, $request) {
            DB::select('select pg_advisory_xact_lock(?)', [(int) $row->id]); // two payments on one invoice never race
            $fresh = $this->findById((int) $row->id);
            abort_if($fresh->status === 'void', 422, 'This invoice is void.');
            $balance = $billing->balance($fresh);
            if ($data['amount_minor'] > $balance) {
                throw ValidationException::withMessages(['amount_minor' => ['The payment is more than the balance of '.number_format($balance / 100, 2).'.']]);
            }
            DB::table('platform_payments')->insert([
                'public_id' => (string) Str::ulid(), 'invoice_id' => $fresh->id, 'tenant_id' => $fresh->tenant_id, 'account_id' => $data['account_id'] ?? null,
                'amount_minor' => $data['amount_minor'], 'currency' => $fresh->currency, 'method' => $data['method'], 'reference' => $data['reference'] ?? null,
                'received_at' => isset($data['received_on']) ? $data['received_on'].' 12:00:00' : now(), 'recorded_by' => $request->user()->name, 'created_at' => now(),
            ]);
            $billing->settle((int) $fresh->id, $request->user()->name);
        });
        Audit::record($request, 'payment_recorded', Tenant::query()->find($row->tenant_id), ['number' => $row->number, 'amount_minor' => $data['amount_minor'], 'method' => $data['method']]);

        return response()->json(['data' => $this->summary($this->findById((int) $row->id), $billing)], 201);
    }

    public function refund(Request $request, string $payment): JsonResponse
    {
        $pay = DB::table('platform_payments')->where('public_id', $payment)->first();
        abort_if($pay === null, 404);
        abort_if((bool) $pay->is_test, 422, 'This was a test payment. No money moved, so there is nothing to refund.');
        $data = $request->validate([
            'amount_minor' => ['required', 'integer', 'min:1'],
            'reason' => ['required', 'string', 'max:200'],
            'account_id' => ['nullable', 'integer', Rule::exists('platform_accounts', 'id')],
        ]);
        DB::transaction(function () use ($pay, $data, $request) {
            DB::select('select pg_advisory_xact_lock(?)', [(int) $pay->id + 1_000_000]);
            DB::select('select pg_advisory_xact_lock(?)', [7002]);
            $account = $data['account_id'] ?? $pay->account_id;
            if ($account !== null && $data['amount_minor'] > (new Books)->balance((int) $account)) {
                throw ValidationException::withMessages(['amount_minor' => ['That account does not have enough to refund this amount.']]);
            }
            $left = (int) $pay->amount_minor - (int) DB::table('platform_refunds')->where('payment_id', $pay->id)->sum('amount_minor');
            if ($data['amount_minor'] > $left) {
                throw ValidationException::withMessages(['amount_minor' => ['You can refund at most '.number_format($left / 100, 2).' of this payment.']]);
            }
            DB::table('platform_refunds')->insert([
                'payment_id' => $pay->id, 'invoice_id' => $pay->invoice_id, 'account_id' => $data['account_id'] ?? $pay->account_id, 'amount_minor' => $data['amount_minor'],
                'reason' => $data['reason'], 'refunded_at' => now(), 'recorded_by' => $request->user()->name, 'created_at' => now(),
            ]);
        });
        Audit::record($request, 'refund_recorded', Tenant::query()->find($pay->tenant_id), ['amount_minor' => $data['amount_minor'], 'reason' => $data['reason']]);

        return response()->json(['data' => $this->summary($this->findById((int) $pay->invoice_id), new Billing)], 201);
    }

    /** Every payment received, newest first, with what was refunded. */
    public function payments(Request $request): JsonResponse
    {
        $q = DB::table('platform_payments as p')->join('platform_invoices as i', 'i.id', '=', 'p.invoice_id')->join('tenants as t', 't.id', '=', 'p.tenant_id')
            ->select('p.*', 'i.number', 'i.public_id as invoice_public', 't.name as restaurant', 't.public_id as restaurant_id')->orderByDesc('p.received_at')->orderByDesc('p.id');
        if ($from = $request->query('from')) {
            $q->where('p.received_at', '>=', $from);
        }
        if ($to = $request->query('to')) {
            $q->where('p.received_at', '<', date('Y-m-d', strtotime($to.' +1 day')));
        }
        if ($method = $request->query('method')) {
            $q->where('p.method', $method);
        }

        return response()->json(['data' => $q->limit(500)->get()->map(fn (stdClass $p) => [
            'id' => $p->public_id, 'invoice' => $p->number, 'invoice_id' => $p->invoice_public, 'restaurant' => $p->restaurant, 'restaurant_id' => $p->restaurant_id,
            'amount_minor' => (int) $p->amount_minor, 'currency' => $p->currency, 'refunded_minor' => (int) DB::table('platform_refunds')->where('payment_id', $p->id)->sum('amount_minor'),
            'method' => $p->method, 'reference' => $p->reference, 'received_at' => $p->received_at, 'recorded_by' => $p->recorded_by, 'is_test' => (bool) $p->is_test,
        ])->all(), 'currency' => Billing::currency()]);
    }

    private function find(string $publicId): stdClass
    {
        $row = DB::table('platform_invoices as i')->join('tenants as t', 't.id', '=', 'i.tenant_id')->select('i.*', 't.name as restaurant', 't.public_id as restaurant_id')->where('i.public_id', $publicId)->first();
        abort_if($row === null, 404);

        return $row;
    }

    private function findById(int $id): stdClass
    {
        $row = DB::table('platform_invoices as i')->join('tenants as t', 't.id', '=', 'i.tenant_id')->select('i.*', 't.name as restaurant', 't.public_id as restaurant_id')->where('i.id', $id)->first();
        abort_if($row === null, 404);

        return $row;
    }

    /** @return array<string, mixed> */
    private function summary(stdClass $i, Billing $billing): array
    {
        $overdue = $i->status === 'open' && strtotime((string) $i->due_at) < time();

        return [
            'id' => $i->public_id, 'number' => $i->number, 'restaurant' => $i->restaurant, 'restaurant_id' => $i->restaurant_id, 'kind' => $i->kind,
            'status' => $i->status, 'overdue' => $overdue, 'currency' => $i->currency, 'total_minor' => (int) $i->total_minor,
            'paid_minor' => $billing->received((int) $i->id), 'refunded_minor' => $billing->refunded((int) $i->id), 'balance_minor' => $billing->balance($i),
            'issued_at' => $i->issued_at, 'due_at' => $i->due_at,
        ];
    }
}
