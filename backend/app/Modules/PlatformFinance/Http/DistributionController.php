<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Ownership;
use App\Modules\PlatformFinance\ProfitLoss;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Profit distributions to shareholders. Distributable profit is the net profit from the start of the books to the record
 * date, less every distribution already declared. A distribution is not an operating expense: it leaves the account when paid.
 */
class DistributionController extends Controller
{
    /** Distributions with each holder's payout, and what is still distributable today. */
    public function index(): JsonResponse
    {
        $payouts = DB::table('platform_distribution_payouts as p')->join('platform_shareholders as h', 'h.id', '=', 'p.shareholder_id')
            ->orderBy('h.name')->get(['p.distribution_id', 'p.shares', 'p.amount_minor', 'h.name'])->groupBy('distribution_id');

        $rows = DB::table('platform_distributions as d')->leftJoin('platform_accounts as a', 'a.id', '=', 'd.account_id')
            ->orderByDesc('d.record_date')->orderByDesc('d.id')
            ->get(['d.id', 'd.period_from', 'd.period_to', 'd.record_date', 'd.amount_minor', 'd.status', 'd.paid_on', 'a.name as account'])
            ->map(fn (stdClass $d) => [
                'id' => (int) $d->id, 'period_from' => substr((string) $d->period_from, 0, 10), 'period_to' => substr((string) $d->period_to, 0, 10),
                'record_date' => substr((string) $d->record_date, 0, 10), 'amount_minor' => (int) $d->amount_minor, 'status' => $d->status,
                'paid_on' => $d->paid_on === null ? null : substr((string) $d->paid_on, 0, 10), 'account' => $d->account,
                'payouts' => ($payouts[$d->id] ?? collect())->map(fn (stdClass $p) => [
                    'shareholder' => $p->name, 'shares' => (int) $p->shares, 'amount_minor' => (int) $p->amount_minor,
                ])->values()->all(),
            ])->values()->all();

        $today = CarbonImmutable::now(config('dineflow.platform_timezone', 'Asia/Dhaka'))->toDateString();
        $report = (new ProfitLoss)->report(self::BOOKS_START, $today);

        return response()->json([
            'data' => $rows, 'currency' => Billing::currency(),
            'distributable_minor' => $this->distributable($report, $today),
        ]);
    }

    /** Declares a distribution: the amount is split by the shares held on the record date. Nothing is paid yet. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'period_from' => ['required', 'date_format:Y-m-d'],
            'period_to' => ['required', 'date_format:Y-m-d', 'after_or_equal:period_from'],
            'record_date' => ['required', 'date_format:Y-m-d'],
            'amount_minor' => ['required', 'integer', 'min:1', 'max:10000000000'],
        ]);

        $report = (new ProfitLoss)->report(self::BOOKS_START, $data['record_date']);
        if (! $report['costs_set_up']) {
            throw ValidationException::withMessages(['amount_minor' => ['Costs are not set up yet, so profit is not known.']]);
        }
        $distributable = $this->distributable($report, $data['record_date']);
        if ($data['amount_minor'] > $distributable) {
            throw ValidationException::withMessages(['amount_minor' => ["Only {$distributable} minor units are distributable on that record date."]]);
        }

        $holdings = Ownership::holdingsOn($data['record_date']);
        if ($holdings === []) {
            throw ValidationException::withMessages(['record_date' => ['No shares are held on that record date.']]);
        }
        $parts = Ownership::split((int) $data['amount_minor'], $holdings);

        $id = DB::transaction(function () use ($data, $holdings, $parts, $request) {
            $now = now();
            $id = DB::table('platform_distributions')->insertGetId([
                'period_from' => $data['period_from'], 'period_to' => $data['period_to'], 'record_date' => $data['record_date'],
                'amount_minor' => $data['amount_minor'], 'currency' => Billing::currency(), 'status' => 'declared',
                'created_by' => $request->user()?->email, 'created_at' => $now, 'updated_at' => $now,
            ]);
            foreach ($parts as $shareholder => $amount) {
                DB::table('platform_distribution_payouts')->insert([
                    'distribution_id' => $id, 'shareholder_id' => $shareholder, 'shares' => $holdings[$shareholder], 'amount_minor' => $amount,
                    'created_at' => $now, 'updated_at' => $now,
                ]);
            }

            return $id;
        });
        Audit::record($request, 'distribution_declared', null, ['amount_minor' => $data['amount_minor'], 'record_date' => $data['record_date']]);

        return response()->json(['data' => ['id' => $id]], 201);
    }

    /** Marks a declared distribution paid from an account. This is the only point where cash leaves for it. */
    public function pay(Request $request, string $distribution): JsonResponse
    {
        $row = DB::table('platform_distributions')->where('id', (int) $distribution)->first() ?? abort(404);
        $data = $request->validate([
            'account_id' => ['required', 'integer'],
            'paid_on' => ['required', 'date_format:Y-m-d'],
        ]);
        if ($row->status !== 'declared') {
            throw ValidationException::withMessages(['status' => ['This distribution is already paid.']]);
        }
        if (! DB::table('platform_accounts')->where('id', $data['account_id'])->where('is_active', true)->exists()) {
            throw ValidationException::withMessages(['account_id' => ['Choose an active account.']]);
        }
        DB::table('platform_distributions')->where('id', $row->id)->update([
            'status' => 'paid', 'account_id' => $data['account_id'], 'paid_on' => $data['paid_on'], 'updated_at' => now(),
        ]);
        Audit::record($request, 'distribution_paid', null, ['distribution' => (int) $row->id, 'amount_minor' => (int) $row->amount_minor]);

        return response()->json(['data' => ['id' => (int) $row->id, 'status' => 'paid']]);
    }

    /** Cumulative net profit to the record date, less what is already declared. */
    private function distributable(array $report, string $recordDate): int
    {
        if (! $report['costs_set_up']) {
            return 0;
        }
        $declared = (int) DB::table('platform_distributions')->where('record_date', '<=', $recordDate)->sum('amount_minor');

        return (int) $report['totals']['net_profit_minor'] - $declared;
    }

    /** The first day the books can have anything in them; profit is counted from here. */
    private const BOOKS_START = '2000-01-01';
}
