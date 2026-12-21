<?php

namespace App\Modules\PlatformFinance;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * DineFlow's profit and loss for a period, in the platform currency.
 *
 * Revenue is earned, not collected: subscription invoices are spread over the days they cover (see Recognition), other
 * invoices count on their issue date, and other income on the date received. Costs count on the date incurred, paid or not.
 * Cash collected is shown beside the profit but never added to it. Net profit is not reported until costs are set up.
 */
class ProfitLoss
{
    /** @return array<string, mixed> */
    public function report(string $from, string $to): array
    {
        $days = (int) round(CarbonImmutable::parse($from)->diffInDays(CarbonImmutable::parse($to)) + 1);
        $previousTo = CarbonImmutable::parse($from)->subDay();
        $previousFrom = $previousTo->subDays($days - 1);
        $current = $this->period($from, $to);
        $previous = $this->period($previousFrom->toDateString(), $previousTo->toDateString());
        $setUp = (new Books)->isSetUp();

        return [
            'currency' => Billing::currency(),
            'from' => $from,
            'to' => $to,
            'costs_set_up' => $setUp,
            'months' => $current['months'],
            'totals' => $current['totals'],
            'cash' => $current['cash'],
            'expenses' => $current['expenses'],
            'previous' => [
                'from' => $previousFrom->toDateString(),
                'to' => $previousTo->toDateString(),
                'revenue_minor' => $previous['totals']['revenue']['total_minor'],
                'net_profit_minor' => $setUp ? $previous['totals']['net_profit_minor'] : null,
            ],
            'change' => [
                'revenue_percent' => $this->change($current['totals']['revenue']['total_minor'], $previous['totals']['revenue']['total_minor']),
                'net_profit_percent' => $setUp ? $this->change($current['totals']['net_profit_minor'], $previous['totals']['net_profit_minor']) : null,
            ],
        ];
    }

    /** @return array{months: list<array<string, mixed>>, totals: array<string, mixed>, cash: array<string, int>, expenses: array<string, int>} */
    private function period(string $from, string $to): array
    {
        $until = CarbonImmutable::parse($to)->addDay()->toDateString();
        $setUp = (new Books)->isSetUp();

        // Subscription invoices for every restaurant that has one overlapping the period, so a plan change is seen with its neighbour.
        $subs = DB::table('platform_invoices as i')->leftJoin('platform_subscriptions as s', 's.id', '=', 'i.subscription_id')
            ->where('i.kind', 'subscription')->where('i.status', '<>', 'void')
            ->whereIn('i.tenant_id', DB::table('platform_invoices')->where('kind', 'subscription')->where('status', '<>', 'void')
                ->where('period_start', '<', $until)->where('period_end', '>', $from)->select('tenant_id'))
            ->get(['i.id', 'i.tenant_id', 'i.total_minor', 'i.period_start', 'i.period_end', 's.status as sub_status', 's.canceled_at'])
            ->map(fn ($r) => ['id' => (int) $r->id, 'tenant_id' => (int) $r->tenant_id, 'total_minor' => (int) $r->total_minor,
                'period_start' => substr((string) $r->period_start, 0, 10), 'period_end' => substr((string) $r->period_end, 0, 10),
                'cut_at' => $r->sub_status === 'canceled' && $r->canceled_at !== null ? substr((string) $r->canceled_at, 0, 10) : null])->all();
        $subscriptionRevenue = Recognition::byMonth($subs, $from, $to);

        $otherRevenue = [];
        foreach (DB::table('platform_invoices')->where('kind', '<>', 'subscription')->where('status', '<>', 'void')
            ->where('issued_at', '>=', $from)->where('issued_at', '<', $until)->get(['total_minor', 'issued_at']) as $r) {
            $month = substr((string) $r->issued_at, 0, 7);
            $otherRevenue[$month] = ($otherRevenue[$month] ?? 0) + (int) $r->total_minor;
        }
        foreach (DB::table('platform_incomes')->where('status', 'posted')->whereBetween('received_on', [$from, $to])->get(['amount_minor', 'received_on']) as $r) {
            $month = substr((string) $r->received_on, 0, 7);
            $otherRevenue[$month] = ($otherRevenue[$month] ?? 0) + (int) $r->amount_minor;
        }

        $direct = [];
        $operating = [];
        $unpaid = 0;
        $paid = 0;
        foreach (DB::table('platform_expenses as e')->join('finance_categories as c', 'c.id', '=', 'e.category_id')
            ->where('e.status', '<>', 'void')->whereBetween('e.incurred_on', [$from, $to])->get(['e.amount_minor', 'e.incurred_on', 'e.status', 'c.kind']) as $r) {
            $month = substr((string) $r->incurred_on, 0, 7);
            if ($r->kind === 'direct') {
                $direct[$month] = ($direct[$month] ?? 0) + (int) $r->amount_minor;
            } else {
                $operating[$month] = ($operating[$month] ?? 0) + (int) $r->amount_minor;
            }
            if ($r->status === 'paid') {
                $paid += (int) $r->amount_minor;
            } else {
                $unpaid += (int) $r->amount_minor;
            }
        }

        $months = [];
        $cursor = CarbonImmutable::parse($from)->startOfMonth();
        $last = CarbonImmutable::parse($to)->startOfMonth();
        while ($cursor->lessThanOrEqualTo($last)) {
            $key = $cursor->format('Y-m');
            $sub = $subscriptionRevenue[$key] ?? 0;
            $other = $otherRevenue[$key] ?? 0;
            $directCost = $setUp ? ($direct[$key] ?? 0) : null;
            $operatingCost = $setUp ? ($operating[$key] ?? 0) : null;
            $months[] = $this->line($key, $sub, $other, $directCost, $operatingCost);
            $cursor = $cursor->addMonth();
        }

        $totals = $this->sum($months, $setUp);
        $collected = (int) DB::table('platform_payments')->whereBetween('received_at', [$from, $until])->sum('amount_minor')
            - (int) DB::table('platform_refunds')->whereBetween('refunded_at', [$from, $until])->sum('amount_minor');

        return [
            'months' => $months,
            'totals' => $totals,
            'cash' => ['collected_minor' => $collected],
            'expenses' => ['incurred_paid_minor' => $paid, 'incurred_unpaid_minor' => $unpaid],
        ];
    }

    /** @return array<string, mixed> */
    private function line(string $month, int $sub, int $other, ?int $direct, ?int $operating): array
    {
        $revenue = $sub + $other;
        $gross = $direct === null ? null : $revenue - $direct;
        $net = $gross === null || $operating === null ? null : $gross - $operating;

        return [
            'month' => $month,
            'revenue' => ['subscriptions_minor' => $sub, 'other_minor' => $other, 'total_minor' => $revenue],
            'direct_costs_minor' => $direct,
            'gross_profit_minor' => $gross,
            'operating_costs_minor' => $operating,
            'net_profit_minor' => $net,
            'margin_percent' => $net === null || $revenue === 0 ? null : round($net / $revenue * 100, 1),
        ];
    }

    /** @param  list<array<string, mixed>>  $months */
    private function sum(array $months, bool $setUp): array
    {
        $sub = array_sum(array_map(fn ($m) => $m['revenue']['subscriptions_minor'], $months));
        $other = array_sum(array_map(fn ($m) => $m['revenue']['other_minor'], $months));
        $direct = $setUp ? array_sum(array_map(fn ($m) => $m['direct_costs_minor'], $months)) : null;
        $operating = $setUp ? array_sum(array_map(fn ($m) => $m['operating_costs_minor'], $months)) : null;

        return $this->line('total', (int) $sub, (int) $other, $direct === null ? null : (int) $direct, $operating === null ? null : (int) $operating);
    }

    private function change(?int $now, ?int $before): ?float
    {
        if ($now === null || $before === null || $before <= 0) {
            return null;
        }

        return round(($now - $before) / $before * 100, 1);
    }
}
