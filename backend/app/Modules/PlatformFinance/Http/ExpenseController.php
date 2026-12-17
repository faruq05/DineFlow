<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Catalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** What DineFlow spends. Cost incurred (accrual) and cash paid are kept apart: an unpaid expense is a payable, not cash out. */
class ExpenseController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = DB::table('platform_expenses as e')->join('finance_categories as c', 'c.id', '=', 'e.category_id')->leftJoin('platform_accounts as a', 'a.id', '=', 'e.account_id')
            ->select('e.*', 'c.name as category', 'c.kind as category_kind', 'a.name as account')->orderByDesc('e.incurred_on')->orderByDesc('e.id');
        if ($status = $request->query('status')) {
            $q->where('e.status', $status);
        }
        if ($category = $request->query('category_id')) {
            $q->where('e.category_id', $category);
        }
        if ($from = $request->query('from')) {
            $q->where('e.incurred_on', '>=', $from);
        }
        if ($to = $request->query('to')) {
            $q->where('e.incurred_on', '<=', $to);
        }
        if ($search = trim((string) $request->query('q', ''))) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $search).'%';
            $q->where(fn ($w) => $w->where('e.description', 'ilike', $like)->orWhere('e.vendor', 'ilike', $like));
        }
        $rows = $q->limit(500)->get();
        $live = $rows->where('status', '!=', 'void');

        return response()->json([
            'data' => $rows->map(fn (stdClass $e) => $this->row($e))->all(), 'currency' => Billing::currency(),
            'totals' => ['incurred_minor' => (int) $live->sum('amount_minor'), 'paid_minor' => (int) $live->where('status', 'paid')->sum('amount_minor'), 'unpaid_minor' => (int) $live->where('status', 'unpaid')->sum('amount_minor')],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $paid = ($data['status'] ?? 'unpaid') === 'paid';
        if ($paid) {
            $this->requirePaymentDetails($data);
        }
        [$path, $name] = $this->saveAttachment($request);
        $id = DB::table('platform_expenses')->insertGetId([
            'category_id' => $data['category_id'], 'account_id' => $paid ? $data['account_id'] : null, 'vendor' => $data['vendor'] ?? null, 'description' => $data['description'],
            'amount_minor' => $data['amount_minor'], 'currency' => Billing::currency(), 'incurred_on' => $data['incurred_on'], 'status' => $paid ? 'paid' : 'unpaid',
            'paid_on' => $paid ? $data['paid_on'] : null, 'reference' => $data['reference'] ?? null, 'attachment_path' => $path, 'attachment_name' => $name,
            'created_by' => $request->user()->name, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Audit::record($request, 'expense_recorded', null, ['description' => $data['description'], 'amount_minor' => $data['amount_minor'], 'paid' => $paid]);

        return response()->json(['data' => $this->row($this->find($id))], 201);
    }

    /** Only an unpaid expense can be edited. A paid one is part of the cash record: void it with a reason instead. */
    public function update(Request $request, string $expense): JsonResponse
    {
        $row = $this->find((int) $expense);
        abort_unless($row->status === 'unpaid', 422, 'Only an unpaid expense can be edited. Void it and record it again.');
        $data = $this->validated($request);
        [$path, $name] = $this->saveAttachment($request);
        DB::table('platform_expenses')->where('id', $row->id)->update([
            'category_id' => $data['category_id'], 'vendor' => $data['vendor'] ?? null, 'description' => $data['description'], 'amount_minor' => $data['amount_minor'],
            'incurred_on' => $data['incurred_on'], 'reference' => $data['reference'] ?? $row->reference,
            'attachment_path' => $path ?? $row->attachment_path, 'attachment_name' => $name ?? $row->attachment_name, 'updated_at' => now(),
        ]);
        Audit::record($request, 'expense_updated', null, ['description' => $data['description'], 'amount_minor' => $data['amount_minor']]);

        return response()->json(['data' => $this->row($this->find((int) $row->id))]);
    }

    public function pay(Request $request, string $expense): JsonResponse
    {
        $data = $request->validate([
            'account_id' => ['required', 'integer', Rule::exists('platform_accounts', 'id')],
            'paid_on' => ['nullable', 'date', 'before_or_equal:today'],
            'reference' => ['nullable', 'string', 'max:120'],
        ]);
        $paid = DB::transaction(function () use ($expense, $data) {
            DB::select('select pg_advisory_xact_lock(?)', [7003]);
            $row = $this->find((int) $expense);
            abort_unless($row->status === 'unpaid', 422, 'This expense is not waiting for payment.');
            $account = DB::table('platform_accounts')->where('id', $data['account_id'])->first();
            abort_unless($account !== null && $account->is_active, 422, 'Choose an active account.');
            DB::table('platform_expenses')->where('id', $row->id)->update([
                'status' => 'paid', 'account_id' => $data['account_id'], 'paid_on' => $data['paid_on'] ?? now()->toDateString(), 'reference' => $data['reference'] ?? $row->reference, 'updated_at' => now(),
            ]);

            return $row;
        });
        Audit::record($request, 'expense_paid', null, ['description' => $paid->description, 'amount_minor' => (int) $paid->amount_minor]);

        return response()->json(['data' => $this->row($this->find((int) $paid->id))]);
    }

    public function void(Request $request, string $expense): JsonResponse
    {
        $row = $this->find((int) $expense);
        $data = $request->validate(['reason' => ['required', 'string', 'max:200']]);
        abort_if($row->status === 'void', 422, 'This expense is already void.');
        DB::table('platform_expenses')->where('id', $row->id)->update(['status' => 'void', 'void_reason' => $data['reason'], 'updated_at' => now()]);
        Audit::record($request, 'expense_voided', null, ['description' => $row->description, 'amount_minor' => (int) $row->amount_minor, 'was_paid' => $row->status === 'paid', 'reason' => $data['reason']]);

        return response()->json(['data' => $this->row($this->find((int) $row->id))]);
    }

    /** The attachment is private: only signed-in platform staff with finance access can open it. */
    public function attachment(string $expense): StreamedResponse
    {
        $row = $this->find((int) $expense);
        abort_if($row->attachment_path === null || ! Storage::disk('local')->exists($row->attachment_path), 404);

        return Storage::disk('local')->download($row->attachment_path, $row->attachment_name ?? 'attachment');
    }

    public function recurring(): JsonResponse
    {
        $rows = DB::table('platform_recurring_expenses as r')->join('finance_categories as c', 'c.id', '=', 'r.category_id')->select('r.*', 'c.name as category')->orderByDesc('r.is_active')->orderBy('r.next_due_on')->get()
            ->map(fn (stdClass $r) => ['id' => (int) $r->id, 'category_id' => (int) $r->category_id, 'category' => $r->category, 'vendor' => $r->vendor, 'description' => $r->description, 'amount_minor' => (int) $r->amount_minor,
                'interval' => $r->interval, 'next_due_on' => $r->next_due_on, 'active' => (bool) $r->is_active])->all();

        return response()->json(['data' => $rows, 'currency' => Billing::currency()]);
    }

    public function storeRecurring(Request $request): JsonResponse
    {
        $data = $request->validate([
            'category_id' => ['required', 'integer', Rule::exists('finance_categories', 'id')->where('type', 'expense')->where('is_active', true)],
            'vendor' => ['nullable', 'string', 'max:120'],
            'description' => ['required', 'string', 'max:160'],
            'amount_minor' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'interval' => ['required', Rule::in(array_keys(Catalog::intervals()))],
            'next_due_on' => ['required', 'date'],
        ]);
        $id = DB::table('platform_recurring_expenses')->insertGetId($data + ['is_active' => true, 'created_by' => $request->user()->name, 'created_at' => now(), 'updated_at' => now()]);
        Audit::record($request, 'recurring_expense_created', null, ['description' => $data['description'], 'amount_minor' => $data['amount_minor'], 'interval' => $data['interval']]);

        return response()->json(['data' => ['id' => $id]], 201);
    }

    public function updateRecurring(Request $request, string $recurring): JsonResponse
    {
        $row = DB::table('platform_recurring_expenses')->where('id', $recurring)->first();
        abort_if($row === null, 404);
        $data = $request->validate(['is_active' => ['required', 'boolean']]);
        DB::table('platform_recurring_expenses')->where('id', $row->id)->update(['is_active' => $data['is_active'], 'updated_at' => now()]);
        Audit::record($request, $data['is_active'] ? 'recurring_expense_resumed' : 'recurring_expense_stopped', null, ['description' => $row->description]);

        return response()->json(['data' => ['id' => (int) $row->id, 'active' => (bool) $data['is_active']]]);
    }

    /** @return array<string, mixed> */
    private function validated(Request $request): array
    {
        return $request->validate([
            'category_id' => ['required', 'integer', Rule::exists('finance_categories', 'id')->where('type', 'expense')->where('is_active', true)],
            'vendor' => ['nullable', 'string', 'max:120'],
            'description' => ['required', 'string', 'max:160'],
            'amount_minor' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'incurred_on' => ['required', 'date', 'before_or_equal:today'],
            'status' => ['sometimes', Rule::in(['unpaid', 'paid'])],
            'account_id' => ['nullable', 'integer', Rule::exists('platform_accounts', 'id')->where('is_active', true)],
            'paid_on' => ['nullable', 'date', 'before_or_equal:today'],
            'reference' => ['nullable', 'string', 'max:120'],
            'attachment' => ['nullable', 'file', 'max:5120', 'mimes:jpg,jpeg,png,webp,pdf'],
        ]);
    }

    /** @param  array<string, mixed>  $data */
    private function requirePaymentDetails(array &$data): void
    {
        if (empty($data['account_id'])) {
            throw ValidationException::withMessages(['account_id' => ['Choose the account the money came out of.']]);
        }
        $data['paid_on'] = $data['paid_on'] ?? $data['incurred_on'];
    }

    /** @return array{0: ?string, 1: ?string} */
    private function saveAttachment(Request $request): array
    {
        $file = $request->file('attachment');
        if ($file === null) {
            return [null, null];
        }

        return [$file->store('finance/expenses', 'local'), mb_substr($file->getClientOriginalName(), 0, 160)];
    }

    private function find(int $id): stdClass
    {
        $row = DB::table('platform_expenses as e')->join('finance_categories as c', 'c.id', '=', 'e.category_id')->leftJoin('platform_accounts as a', 'a.id', '=', 'e.account_id')
            ->select('e.*', 'c.name as category', 'c.kind as category_kind', 'a.name as account')->where('e.id', $id)->first();
        abort_if($row === null, 404);

        return $row;
    }

    /** @return array<string, mixed> */
    private function row(stdClass $e): array
    {
        return ['id' => (int) $e->id, 'category_id' => (int) $e->category_id, 'category' => $e->category, 'kind' => $e->category_kind, 'vendor' => $e->vendor, 'description' => $e->description,
            'amount_minor' => (int) $e->amount_minor, 'currency' => $e->currency, 'incurred_on' => $e->incurred_on, 'status' => $e->status, 'paid_on' => $e->paid_on,
            'account_id' => $e->account_id === null ? null : (int) $e->account_id, 'account' => $e->account, 'reference' => $e->reference,
            'has_attachment' => $e->attachment_path !== null, 'attachment_name' => $e->attachment_name, 'recurring' => $e->recurring_id !== null,
            'void_reason' => $e->void_reason, 'created_by' => $e->created_by];
    }
}
