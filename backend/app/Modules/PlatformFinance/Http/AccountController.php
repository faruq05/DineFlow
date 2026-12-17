<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Books;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Cash, bank and mobile money accounts, their balances and transaction history, and transfers between them. */
class AccountController extends Controller
{
    public function index(Books $books): JsonResponse
    {
        $balances = $books->balances();
        $rows = DB::table('platform_accounts')->orderByDesc('is_active')->orderBy('name')->get()->map(fn (stdClass $a) => $this->row($a, $balances[(int) $a->id] ?? 0))->all();

        return response()->json(['data' => $rows, 'currency' => Billing::currency(), 'total_minor' => (int) array_sum(array_map(fn (array $r) => $r['active'] ? $r['balance_minor'] : 0, $rows))]);
    }

    /** Account names only (no balances), for whoever records payments and may not see the books. */
    public function options(): JsonResponse
    {
        return response()->json(['data' => DB::table('platform_accounts')->where('is_active', true)->orderBy('name')->get(['id', 'name', 'type'])
            ->map(fn (stdClass $a) => ['id' => (int) $a->id, 'name' => $a->name, 'type' => $a->type])->all()]);
    }

    public function store(Request $request, Books $books): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('platform_accounts', 'name')],
            'type' => ['required', Rule::in(['cash', 'bank', 'mfs'])],
            'opening_balance_minor' => ['sometimes', 'integer', 'min:0', 'max:100000000000000'],
        ]);
        $id = DB::table('platform_accounts')->insertGetId([
            'name' => $data['name'], 'type' => $data['type'], 'currency' => Billing::currency(), 'opening_balance_minor' => $data['opening_balance_minor'] ?? 0,
            'is_active' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Audit::record($request, 'account_created', null, ['account' => $data['name'], 'type' => $data['type']]);

        return response()->json(['data' => $this->row($this->find($id), $books->balance($id))], 201);
    }

    public function update(Request $request, string $account, Books $books): JsonResponse
    {
        $row = $this->find((int) $account);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:80', Rule::unique('platform_accounts', 'name')->ignore($row->id)],
            'is_active' => ['sometimes', 'boolean'],
            'opening_balance_minor' => ['sometimes', 'integer', 'min:0', 'max:100000000000000'],
        ]);
        if (isset($data['opening_balance_minor']) && (int) $data['opening_balance_minor'] !== (int) $row->opening_balance_minor && $books->used((int) $row->id)) {
            throw ValidationException::withMessages(['opening_balance_minor' => ['This account already has transactions, so its opening balance is fixed.']]);
        }
        DB::table('platform_accounts')->where('id', $row->id)->update($data + ['updated_at' => now()]);
        Audit::record($request, 'account_updated', null, ['account' => $row->name, 'changed' => array_keys($data)]);

        return response()->json(['data' => $this->row($this->find((int) $row->id), $books->balance((int) $row->id))]);
    }

    public function transactions(string $account, Books $books): JsonResponse
    {
        $row = $this->find((int) $account);

        return response()->json(['data' => array_reverse($books->transactions((int) $row->id)), 'account' => $this->row($row, $books->balance((int) $row->id)), 'currency' => Billing::currency()]);
    }

    public function transfers(): JsonResponse
    {
        $rows = DB::table('platform_transfers as t')->join('platform_accounts as f', 'f.id', '=', 't.from_account_id')->join('platform_accounts as o', 'o.id', '=', 't.to_account_id')
            ->orderByDesc('t.transferred_on')->orderByDesc('t.id')->limit(200)->get(['t.id', 't.amount_minor', 't.transferred_on', 't.note', 't.created_by', 'f.name as from_name', 'o.name as to_name'])
            ->map(fn (stdClass $t) => ['id' => (int) $t->id, 'from' => $t->from_name, 'to' => $t->to_name, 'amount_minor' => (int) $t->amount_minor, 'date' => $t->transferred_on, 'note' => $t->note, 'by' => $t->created_by])->all();

        return response()->json(['data' => $rows, 'currency' => Billing::currency()]);
    }

    public function transfer(Request $request, Books $books): JsonResponse
    {
        $data = $request->validate([
            'from_account_id' => ['required', 'integer', Rule::exists('platform_accounts', 'id')],
            'to_account_id' => ['required', 'integer', 'different:from_account_id', Rule::exists('platform_accounts', 'id')],
            'amount_minor' => ['required', 'integer', 'min:1'],
            'transferred_on' => ['nullable', 'date', 'before_or_equal:today'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $from = $this->find((int) $data['from_account_id']);
        $to = $this->find((int) $data['to_account_id']);
        DB::transaction(function () use ($data, $from, $to, $books, $request) {
            DB::select('select pg_advisory_xact_lock(?)', [7002]); // one transfer at a time, so the balance check cannot race
            abort_unless($from->is_active && $to->is_active, 422, 'Both accounts must be active.');
            abort_unless($from->currency === $to->currency, 422, 'Accounts must use the same currency.');
            if ($data['amount_minor'] > $books->balance((int) $from->id)) {
                throw ValidationException::withMessages(['amount_minor' => ["{$from->name} does not have that much."]]);
            }
            DB::table('platform_transfers')->insert([
                'from_account_id' => $from->id, 'to_account_id' => $to->id, 'amount_minor' => $data['amount_minor'], 'currency' => $from->currency,
                'transferred_on' => $data['transferred_on'] ?? now()->toDateString(), 'note' => $data['note'] ?? null, 'created_by' => $request->user()->name, 'created_at' => now(),
            ]);
        });
        Audit::record($request, 'transfer_recorded', null, ['from' => $from->name, 'to' => $to->name, 'amount_minor' => $data['amount_minor']]);

        return response()->json(['data' => ['from_balance_minor' => $books->balance((int) $from->id), 'to_balance_minor' => $books->balance((int) $to->id)]], 201);
    }

    private function find(int $id): stdClass
    {
        $row = DB::table('platform_accounts')->where('id', $id)->first();
        abort_if($row === null, 404);

        return $row;
    }

    /** @return array<string, mixed> */
    private function row(stdClass $a, int $balance): array
    {
        return ['id' => (int) $a->id, 'name' => $a->name, 'type' => $a->type, 'currency' => $a->currency, 'opening_balance_minor' => (int) $a->opening_balance_minor,
            'balance_minor' => $balance, 'active' => (bool) $a->is_active];
    }
}
