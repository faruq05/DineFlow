<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Ownership;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Shareholders, the share ledger, transfers between holders and investments (cash for shares). Ownership comes from the
 * ledger only. An investment is an account inflow and shareholder capital: it is never revenue.
 */
class EquityController extends Controller
{
    /** Holders with their shares and ownership today, plus the capital invested and profit received. */
    public function index(): JsonResponse
    {
        $asOf = $this->today();
        $holdings = Ownership::holdingsOn($asOf);
        $total = array_sum($holdings);
        $invested = DB::table('platform_investments')->select('shareholder_id', DB::raw('sum(amount_minor) as total'))->groupBy('shareholder_id')->pluck('total', 'shareholder_id');
        $received = DB::table('platform_distribution_payouts as p')->join('platform_distributions as d', 'd.id', '=', 'p.distribution_id')
            ->where('d.status', 'paid')->select('p.shareholder_id', DB::raw('sum(p.amount_minor) as total'))->groupBy('p.shareholder_id')->pluck('total', 'shareholder_id');

        $rows = DB::table('platform_shareholders')->orderBy('name')->get()->map(function (stdClass $h) use ($holdings, $total, $invested, $received) {
            $id = (int) $h->id;
            $shares = $holdings[$id] ?? 0;

            return [
                'id' => $id, 'name' => $h->name, 'email' => $h->email, 'is_active' => (bool) $h->is_active,
                'shares' => $shares,
                'ownership_percent' => $total > 0 ? round($shares / $total * 100, 2) : 0.0,
                'invested_minor' => (int) ($invested[$id] ?? 0),
                'distributions_received_minor' => (int) ($received[$id] ?? 0),
            ];
        })->all();

        return response()->json([
            'data' => $rows, 'currency' => Billing::currency(), 'as_of' => $asOf,
            'total_shares' => $total,
            'capital_minor' => (int) DB::table('platform_investments')->sum('amount_minor'),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:160'],
        ]);
        $id = DB::table('platform_shareholders')->insertGetId([
            'name' => $data['name'], 'email' => $data['email'] ?? null, 'is_active' => true,
            'created_by' => $request->user()?->email, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Audit::record($request, 'shareholder_created', null, ['shareholder' => $data['name']]);

        return response()->json(['data' => ['id' => $id]], 201);
    }

    public function update(Request $request, string $shareholder): JsonResponse
    {
        $row = $this->holder((int) $shareholder);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'email' => ['sometimes', 'nullable', 'email', 'max:160'],
            'is_active' => ['sometimes', 'boolean'],
        ]);
        DB::table('platform_shareholders')->where('id', $row->id)->update($data + ['updated_at' => now()]);
        Audit::record($request, 'shareholder_updated', null, ['shareholder' => $data['name'] ?? $row->name]);

        return response()->json(['data' => ['id' => (int) $row->id]]);
    }

    /** Every ledger row of one holder, oldest first, with the shares held after each row. */
    public function ledger(string $shareholder): JsonResponse
    {
        $row = $this->holder((int) $shareholder);
        $rows = DB::table('platform_share_transactions as t')->leftJoin('platform_shareholders as c', 'c.id', '=', 't.counterparty_id')
            ->where('t.shareholder_id', $row->id)->orderBy('t.transacted_on')->orderBy('t.id')
            ->get(['t.id', 't.type', 't.shares', 't.transacted_on', 't.investment_id', 't.note', 'c.name as counterparty']);

        $held = 0;
        $data = $rows->map(function (stdClass $r) use (&$held) {
            $held += $r->type === 'transfer_out' ? -(int) $r->shares : (int) $r->shares;

            return [
                'id' => (int) $r->id, 'type' => $r->type, 'shares' => (int) $r->shares, 'date' => substr((string) $r->transacted_on, 0, 10),
                'counterparty' => $r->counterparty, 'investment_id' => $r->investment_id === null ? null : (int) $r->investment_id,
                'note' => $r->note, 'held_after' => $held,
            ];
        })->values()->all();

        return response()->json(['data' => $data, 'holder' => ['id' => (int) $row->id, 'name' => $row->name], 'shares' => $held]);
    }

    /** Shares issued without cash, for example founding shares. Cash comes in through investments. */
    public function issue(Request $request): JsonResponse
    {
        $data = $request->validate([
            'shareholder_id' => ['required', 'integer'],
            'shares' => ['required', 'integer', 'min:1', 'max:100000000'],
            'transacted_on' => ['required', 'date_format:Y-m-d'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $holder = $this->holder((int) $data['shareholder_id']);
        DB::table('platform_share_transactions')->insert([
            'shareholder_id' => $holder->id, 'type' => 'issue', 'shares' => $data['shares'], 'transacted_on' => $data['transacted_on'],
            'note' => $data['note'] ?? null, 'created_by' => $request->user()?->email, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Audit::record($request, 'shares_issued', null, ['shareholder' => $holder->name, 'shares' => $data['shares']]);

        return response()->json(['data' => ['shares' => $data['shares']]], 201);
    }

    /** Moves shares between two holders. Both rows are written together, and the sender must hold enough that day. */
    public function transfer(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from_shareholder_id' => ['required', 'integer', 'different:to_shareholder_id'],
            'to_shareholder_id' => ['required', 'integer'],
            'shares' => ['required', 'integer', 'min:1', 'max:100000000'],
            'transacted_on' => ['required', 'date_format:Y-m-d'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $from = $this->holder((int) $data['from_shareholder_id']);
        $to = $this->holder((int) $data['to_shareholder_id']);
        $held = Ownership::holdingsOn($data['transacted_on'])[(int) $from->id] ?? 0;
        if ($data['shares'] > $held) {
            throw ValidationException::withMessages(['shares' => ["{$from->name} holds {$held} shares on that date."]]);
        }

        DB::transaction(function () use ($data, $from, $to, $request) {
            $base = ['transacted_on' => $data['transacted_on'], 'shares' => $data['shares'], 'note' => $data['note'] ?? null,
                'created_by' => $request->user()?->email, 'created_at' => now(), 'updated_at' => now()];
            DB::table('platform_share_transactions')->insert($base + ['shareholder_id' => $from->id, 'type' => 'transfer_out', 'counterparty_id' => $to->id]);
            DB::table('platform_share_transactions')->insert($base + ['shareholder_id' => $to->id, 'type' => 'transfer_in', 'counterparty_id' => $from->id]);
        });
        Audit::record($request, 'shares_transferred', null, ['from' => $from->name, 'to' => $to->name, 'shares' => $data['shares']]);

        return response()->json(['data' => ['shares' => $data['shares']]], 201);
    }

    /** Investments: cash into an account, and shares issued to the investor for it, in one step. */
    public function investments(): JsonResponse
    {
        $rows = DB::table('platform_investments as v')->join('platform_shareholders as h', 'h.id', '=', 'v.shareholder_id')
            ->join('platform_accounts as a', 'a.id', '=', 'v.account_id')
            ->orderByDesc('v.invested_on')->orderByDesc('v.id')
            ->get(['v.id', 'v.amount_minor', 'v.invested_on', 'v.note', 'h.name as shareholder', 'a.name as account'])
            ->map(fn (stdClass $r) => [
                'id' => (int) $r->id, 'shareholder' => $r->shareholder, 'account' => $r->account, 'amount_minor' => (int) $r->amount_minor,
                'date' => substr((string) $r->invested_on, 0, 10), 'note' => $r->note,
                'shares' => (int) DB::table('platform_share_transactions')->where('investment_id', $r->id)->sum('shares'),
            ])->values()->all();

        return response()->json(['data' => $rows, 'currency' => Billing::currency(), 'total_minor' => (int) DB::table('platform_investments')->sum('amount_minor')]);
    }

    public function storeInvestment(Request $request): JsonResponse
    {
        $data = $request->validate([
            'shareholder_id' => ['required', 'integer'],
            'account_id' => ['required', 'integer'],
            'amount_minor' => ['required', 'integer', 'min:1', 'max:10000000000'],
            'shares' => ['required', 'integer', 'min:1', 'max:100000000'],
            'invested_on' => ['required', 'date_format:Y-m-d'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $holder = $this->holder((int) $data['shareholder_id']);
        $account = DB::table('platform_accounts')->where('id', $data['account_id'])->where('is_active', true)->first();
        if ($account === null) {
            throw ValidationException::withMessages(['account_id' => ['Choose an active account.']]);
        }

        $id = DB::transaction(function () use ($data, $holder, $request) {
            $now = now();
            $investment = DB::table('platform_investments')->insertGetId([
                'shareholder_id' => $holder->id, 'account_id' => $data['account_id'], 'amount_minor' => $data['amount_minor'], 'currency' => Billing::currency(),
                'invested_on' => $data['invested_on'], 'note' => $data['note'] ?? null, 'created_by' => $request->user()?->email, 'created_at' => $now, 'updated_at' => $now,
            ]);
            DB::table('platform_share_transactions')->insert([
                'shareholder_id' => $holder->id, 'type' => 'issue', 'shares' => $data['shares'], 'investment_id' => $investment,
                'transacted_on' => $data['invested_on'], 'note' => $data['note'] ?? null, 'created_by' => $request->user()?->email, 'created_at' => $now, 'updated_at' => $now,
            ]);

            return $investment;
        });
        Audit::record($request, 'investment_recorded', null, ['shareholder' => $holder->name, 'amount_minor' => $data['amount_minor'], 'shares' => $data['shares']]);

        return response()->json(['data' => ['id' => $id]], 201);
    }

    private function holder(int $id): stdClass
    {
        return DB::table('platform_shareholders')->where('id', $id)->first() ?? abort(404);
    }

    private function today(): string
    {
        return CarbonImmutable::now(config('dineflow.platform_timezone', 'Asia/Dhaka'))->toDateString();
    }
}
