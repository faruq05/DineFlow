<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\ProfitLoss;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Commission agreements (a percentage of revenue or net profit, or a fixed amount per period). Accruing a period stores an
 * earned entry with its basis, so the liability can always be explained. Earned commission is an operating cost in the P&L
 * on the day its period ends; paying it reduces cash and the outstanding balance.
 */
class CommissionController extends Controller
{
    public function agreements(): JsonResponse
    {
        $sums = DB::table('platform_commission_entries')->select('agreement_id', 'status', DB::raw('sum(amount_minor) as total'))
            ->groupBy('agreement_id', 'status')->get()->groupBy('agreement_id');

        $rows = DB::table('platform_commission_agreements')->orderByDesc('is_active')->orderBy('recipient')->get()
            ->map(function (stdClass $a) use ($sums) {
                $by = ($sums[$a->id] ?? collect())->pluck('total', 'status');

                return [
                    'id' => (int) $a->id, 'recipient' => $a->recipient, 'type' => $a->type, 'basis' => $a->basis,
                    'rate_bp' => $a->rate_bp === null ? null : (int) $a->rate_bp, 'fixed_minor' => $a->fixed_minor === null ? null : (int) $a->fixed_minor,
                    'starts_on' => substr((string) $a->starts_on, 0, 10), 'ends_on' => $a->ends_on === null ? null : substr((string) $a->ends_on, 0, 10),
                    'is_active' => (bool) $a->is_active,
                    'earned_minor' => (int) ($by['earned'] ?? 0) + (int) ($by['paid'] ?? 0),
                    'paid_minor' => (int) ($by['paid'] ?? 0),
                    'outstanding_minor' => (int) ($by['earned'] ?? 0),
                ];
            })->values()->all();

        return response()->json(['data' => $rows, 'currency' => Billing::currency()]);
    }

    public function storeAgreement(Request $request): JsonResponse
    {
        $data = $request->validate([
            'recipient' => ['required', 'string', 'max:120'],
            'type' => ['required', 'in:percent,fixed'],
            'basis' => ['required_if:type,percent', 'nullable', 'in:revenue,net_profit'],
            'rate_bp' => ['required_if:type,percent', 'nullable', 'integer', 'min:1', 'max:10000'],
            'fixed_minor' => ['required_if:type,fixed', 'nullable', 'integer', 'min:1', 'max:10000000000'],
            'starts_on' => ['required', 'date_format:Y-m-d'],
            'ends_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:starts_on'],
        ]);
        $percent = $data['type'] === 'percent';
        $id = DB::table('platform_commission_agreements')->insertGetId([
            'recipient' => $data['recipient'], 'type' => $data['type'],
            'basis' => $percent ? $data['basis'] : null, 'rate_bp' => $percent ? $data['rate_bp'] : null, 'fixed_minor' => $percent ? null : $data['fixed_minor'],
            'starts_on' => $data['starts_on'], 'ends_on' => $data['ends_on'] ?? null, 'is_active' => true,
            'created_by' => $request->user()?->email, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Audit::record($request, 'commission_agreement_created', null, ['recipient' => $data['recipient'], 'type' => $data['type']]);

        return response()->json(['data' => ['id' => $id]], 201);
    }

    /** Only switches an agreement on or off, or sets its end date. Terms already accrued never change. */
    public function updateAgreement(Request $request, string $agreement): JsonResponse
    {
        $row = $this->agreement((int) $agreement);
        $data = $request->validate([
            'is_active' => ['sometimes', 'boolean'],
            'ends_on' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:'.substr((string) $row->starts_on, 0, 10)],
        ]);
        DB::table('platform_commission_agreements')->where('id', $row->id)->update($data + ['updated_at' => now()]);
        Audit::record($request, 'commission_agreement_updated', null, ['recipient' => $row->recipient]);

        return response()->json(['data' => ['id' => (int) $row->id]]);
    }

    /** Accrues one period: the basis is read from the P&L for those days and the commission is stored as an earned entry. */
    public function accrue(Request $request, string $agreement): JsonResponse
    {
        $row = $this->agreement((int) $agreement);
        $data = $request->validate([
            'period_from' => ['required', 'date_format:Y-m-d'],
            'period_to' => ['required', 'date_format:Y-m-d', 'after_or_equal:period_from'],
        ]);
        $from = $data['period_from'];
        $to = $data['period_to'];
        $today = CarbonImmutable::now(config('dineflow.platform_timezone', 'Asia/Dhaka'))->toDateString();

        if (! $row->is_active) {
            throw ValidationException::withMessages(['period_from' => ['This agreement is switched off.']]);
        }
        if ($from < substr((string) $row->starts_on, 0, 10) || ($row->ends_on !== null && $to > substr((string) $row->ends_on, 0, 10))) {
            throw ValidationException::withMessages(['period_from' => ['The period is outside the agreement dates.']]);
        }
        if ($to >= $today) {
            throw ValidationException::withMessages(['period_to' => ['The period has not ended yet.']]);
        }
        $overlap = DB::table('platform_commission_entries')->where('agreement_id', $row->id)->where('period_from', '<=', $to)->where('period_to', '>=', $from)->exists();
        if ($overlap) {
            throw ValidationException::withMessages(['period_from' => ['Commission is already accrued for part of this period.']]);
        }

        $basis = null;
        if ($row->type === 'percent') {
            $report = (new ProfitLoss)->report($from, $to);
            if ($row->basis === 'net_profit' && ! $report['costs_set_up']) {
                throw ValidationException::withMessages(['period_from' => ['Costs are not set up yet, so net profit is not known.']]);
            }
            $basis = $row->basis === 'net_profit' ? (int) $report['totals']['net_profit_minor'] : (int) $report['totals']['revenue']['total_minor'];
            $amount = max(0, intdiv($basis * (int) $row->rate_bp, 10000));
        } else {
            $amount = (int) $row->fixed_minor;
        }

        $id = DB::table('platform_commission_entries')->insertGetId([
            'agreement_id' => $row->id, 'period_from' => $from, 'period_to' => $to, 'basis_minor' => $basis, 'amount_minor' => $amount,
            'status' => 'earned', 'created_by' => $request->user()?->email, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Audit::record($request, 'commission_accrued', null, ['recipient' => $row->recipient, 'amount_minor' => $amount]);

        return response()->json(['data' => ['id' => $id, 'amount_minor' => $amount, 'basis_minor' => $basis]], 201);
    }

    /** Every accrued entry, oldest period first. The outstanding total is the sum of the earned ones. */
    public function entries(): JsonResponse
    {
        $rows = DB::table('platform_commission_entries as e')->join('platform_commission_agreements as a', 'a.id', '=', 'e.agreement_id')
            ->leftJoin('platform_accounts as acc', 'acc.id', '=', 'e.account_id')
            ->orderBy('e.period_to')->orderBy('e.id')
            ->get(['e.id', 'e.period_from', 'e.period_to', 'e.basis_minor', 'e.amount_minor', 'e.status', 'e.paid_on', 'a.recipient', 'a.type', 'a.basis', 'acc.name as account'])
            ->map(fn (stdClass $e) => [
                'id' => (int) $e->id, 'recipient' => $e->recipient, 'type' => $e->type, 'basis' => $e->basis,
                'period_from' => substr((string) $e->period_from, 0, 10), 'period_to' => substr((string) $e->period_to, 0, 10),
                'basis_minor' => $e->basis_minor === null ? null : (int) $e->basis_minor, 'amount_minor' => (int) $e->amount_minor,
                'status' => $e->status, 'paid_on' => $e->paid_on === null ? null : substr((string) $e->paid_on, 0, 10), 'account' => $e->account,
            ])->values()->all();

        return response()->json([
            'data' => $rows, 'currency' => Billing::currency(),
            'outstanding_minor' => (int) DB::table('platform_commission_entries')->where('status', 'earned')->sum('amount_minor'),
        ]);
    }

    /** Pays one earned entry from an account. This is the only point where cash leaves for commission. */
    public function pay(Request $request, string $entry): JsonResponse
    {
        $row = DB::table('platform_commission_entries')->where('id', (int) $entry)->first() ?? abort(404);
        $data = $request->validate([
            'account_id' => ['required', 'integer'],
            'paid_on' => ['required', 'date_format:Y-m-d'],
        ]);
        if ($row->status !== 'earned') {
            throw ValidationException::withMessages(['status' => ['This commission is already paid.']]);
        }
        if (! DB::table('platform_accounts')->where('id', $data['account_id'])->where('is_active', true)->exists()) {
            throw ValidationException::withMessages(['account_id' => ['Choose an active account.']]);
        }
        DB::table('platform_commission_entries')->where('id', $row->id)->update([
            'status' => 'paid', 'account_id' => $data['account_id'], 'paid_on' => $data['paid_on'], 'updated_at' => now(),
        ]);
        Audit::record($request, 'commission_paid', null, ['entry' => (int) $row->id, 'amount_minor' => (int) $row->amount_minor]);

        return response()->json(['data' => ['id' => (int) $row->id, 'status' => 'paid']]);
    }

    private function agreement(int $id): stdClass
    {
        return DB::table('platform_commission_agreements')->where('id', $id)->first() ?? abort(404);
    }
}
