<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use stdClass;

/**
 * Revenue categories, other income, and the revenue summary. Subscription and other invoiced revenue is read from invoices
 * and cannot be typed in again here, so it is never counted twice.
 */
class IncomeController extends Controller
{
    /** Invoice kind => revenue category key. */
    private const KIND_KEY = ['subscription' => 'subscriptions', 'setup' => 'setup', 'addon' => 'addon', 'usage' => 'usage', 'other' => 'other'];

    public function categories(Request $request): JsonResponse
    {
        $q = DB::table('finance_categories')->orderBy('type')->orderBy('sort')->orderBy('id');
        if ($type = $request->query('type')) {
            $q->where('type', $type);
        }

        return response()->json(['data' => $q->get()->map(fn (stdClass $c) => $this->category($c))->all()]);
    }

    public function storeCategory(Request $request): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(['revenue', 'expense'])],
            'kind' => ['nullable', Rule::in(['direct', 'operating'])],
            'name' => ['required', 'string', 'max:80', Rule::unique('finance_categories', 'name')->where('type', $request->input('type'))],
        ]);
        abort_if($data['type'] === 'expense' && empty($data['kind']), 422, 'Say whether this expense is a direct service cost or an operating cost.');
        $id = DB::table('finance_categories')->insertGetId([
            'type' => $data['type'], 'kind' => $data['type'] === 'expense' ? $data['kind'] : null, 'name' => $data['name'],
            'sort' => 100 + (int) DB::table('finance_categories')->count(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        Audit::record($request, 'category_created', null, ['name' => $data['name'], 'type' => $data['type']]);

        return response()->json(['data' => $this->category($this->findCategory($id))], 201);
    }

    /** Rename or switch off a category. Past records keep it; built-in ones the code relies on cannot be switched off. */
    public function updateCategory(Request $request, string $category): JsonResponse
    {
        $row = $this->findCategory((int) $category);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:80', Rule::unique('finance_categories', 'name')->where('type', $row->type)->ignore($row->id)],
            'kind' => ['sometimes', Rule::in(['direct', 'operating'])],
            'is_active' => ['sometimes', 'boolean'],
        ]);
        abort_if(($data['is_active'] ?? true) === false && $row->key === 'subscriptions', 422, 'Subscriptions revenue cannot be switched off.');
        abort_if(isset($data['kind']) && $row->type !== 'expense', 422, 'Only expense categories have a kind.');
        DB::table('finance_categories')->where('id', $row->id)->update($data + ['updated_at' => now()]);
        Audit::record($request, 'category_updated', null, ['name' => $row->name, 'changed' => array_keys($data)]);

        return response()->json(['data' => $this->category($this->findCategory((int) $row->id))]);
    }

    public function index(Request $request): JsonResponse
    {
        $q = DB::table('platform_incomes as i')->join('finance_categories as c', 'c.id', '=', 'i.category_id')->join('platform_accounts as a', 'a.id', '=', 'i.account_id')
            ->select('i.*', 'c.name as category', 'a.name as account')->orderByDesc('i.received_on')->orderByDesc('i.id');
        if ($from = $request->query('from')) {
            $q->where('i.received_on', '>=', $from);
        }
        if ($to = $request->query('to')) {
            $q->where('i.received_on', '<=', $to);
        }

        return response()->json(['data' => $q->limit(500)->get()->map(fn (stdClass $i) => $this->income($i))->all(), 'currency' => Billing::currency()]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'category_id' => ['required', 'integer', Rule::exists('finance_categories', 'id')->where('type', 'revenue')->where('is_active', true)],
            'account_id' => ['required', 'integer', Rule::exists('platform_accounts', 'id')->where('is_active', true)],
            'description' => ['required', 'string', 'max:160'],
            'amount_minor' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'received_on' => ['required', 'date', 'before_or_equal:today'],
        ]);
        $key = DB::table('finance_categories')->where('id', $data['category_id'])->value('key');
        abort_if($key === 'subscriptions', 422, 'Subscription revenue comes from subscription invoices. Issue an invoice instead, so it is not counted twice.');
        $id = DB::table('platform_incomes')->insertGetId($data + ['currency' => Billing::currency(), 'status' => 'posted', 'created_by' => $request->user()->name, 'created_at' => now(), 'updated_at' => now()]);
        Audit::record($request, 'income_recorded', null, ['description' => $data['description'], 'amount_minor' => $data['amount_minor']]);

        return response()->json(['data' => ['id' => $id]], 201);
    }

    public function void(Request $request, string $income): JsonResponse
    {
        $row = DB::table('platform_incomes')->where('id', $income)->first();
        abort_if($row === null, 404);
        $data = $request->validate(['reason' => ['required', 'string', 'max:200']]);
        abort_if($row->status === 'void', 422, 'This income is already void.');
        DB::table('platform_incomes')->where('id', $row->id)->update(['status' => 'void', 'void_reason' => $data['reason'], 'updated_at' => now()]);
        Audit::record($request, 'income_voided', null, ['description' => $row->description, 'amount_minor' => (int) $row->amount_minor, 'reason' => $data['reason']]);

        return response()->json(['data' => ['id' => (int) $row->id, 'status' => 'void']]);
    }

    /**
     * Revenue by category for a date range: invoiced (billed on invoices issued in the range, void excluded),
     * collected (cash received in the range against those invoice kinds, less refunds) and other income posted.
     * Invoiced and collected are shown side by side on purpose: they are not the same thing.
     */
    public function revenue(Request $request): JsonResponse
    {
        $range = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);
        $from = $range['from'] ?? now()->startOfMonth()->toDateString();
        $to = $range['to'] ?? now()->toDateString();
        $until = date('Y-m-d', strtotime($to.' +1 day'));

        $invoiced = DB::table('platform_invoices')->where('status', '<>', 'void')->where('issued_at', '>=', $from)->where('issued_at', '<', $until)
            ->selectRaw('kind, sum(total_minor) as total')->groupBy('kind')->pluck('total', 'kind');
        $collected = DB::table('platform_payments as p')->join('platform_invoices as i', 'i.id', '=', 'p.invoice_id')->where('p.is_test', false)->where('p.received_at', '>=', $from)->where('p.received_at', '<', $until)
            ->selectRaw('i.kind, sum(p.amount_minor) as total')->groupBy('i.kind')->pluck('total', 'kind');
        $refunded = DB::table('platform_refunds as r')->join('platform_invoices as i', 'i.id', '=', 'r.invoice_id')->where('r.refunded_at', '>=', $from)->where('r.refunded_at', '<', $until)
            ->selectRaw('i.kind, sum(r.amount_minor) as total')->groupBy('i.kind')->pluck('total', 'kind');
        $other = DB::table('platform_incomes')->where('status', 'posted')->whereBetween('received_on', [$from, $to])->selectRaw('category_id, sum(amount_minor) as total')->groupBy('category_id')->pluck('total', 'category_id');

        $rows = [];
        foreach (DB::table('finance_categories')->where('type', 'revenue')->orderBy('sort')->get() as $c) {
            $kinds = array_keys(array_filter(self::KIND_KEY, fn (string $k) => $k === $c->key));
            $sum = fn ($map) => (int) collect($kinds)->sum(fn (string $k) => (int) ($map[$k] ?? 0));
            $manual = (int) ($other[$c->id] ?? 0);
            $rows[] = ['category_id' => (int) $c->id, 'category' => $c->name, 'invoiced_minor' => $sum($invoiced), 'collected_minor' => $sum($collected) - $sum($refunded) + $manual, 'other_income_minor' => $manual, 'earned_minor' => $sum($invoiced) + $manual];
        }

        return response()->json(['data' => [
            'from' => $from, 'to' => $to, 'currency' => Billing::currency(), 'categories' => $rows,
            'totals' => ['invoiced_minor' => (int) array_sum(array_column($rows, 'invoiced_minor')), 'collected_minor' => (int) array_sum(array_column($rows, 'collected_minor')),
                'other_income_minor' => (int) array_sum(array_column($rows, 'other_income_minor'))],
        ]]);
    }

    private function findCategory(int $id): stdClass
    {
        $row = DB::table('finance_categories')->where('id', $id)->first();
        abort_if($row === null, 404);

        return $row;
    }

    /** @return array<string, mixed> */
    private function category(stdClass $c): array
    {
        return ['id' => (int) $c->id, 'type' => $c->type, 'kind' => $c->kind, 'name' => $c->name, 'built_in' => $c->key !== null, 'active' => (bool) $c->is_active];
    }

    /** @return array<string, mixed> */
    private function income(stdClass $i): array
    {
        return ['id' => (int) $i->id, 'category_id' => (int) $i->category_id, 'category' => $i->category, 'account' => $i->account, 'description' => $i->description,
            'amount_minor' => (int) $i->amount_minor, 'received_on' => $i->received_on, 'status' => $i->status, 'void_reason' => $i->void_reason, 'created_by' => $i->created_by];
    }
}
