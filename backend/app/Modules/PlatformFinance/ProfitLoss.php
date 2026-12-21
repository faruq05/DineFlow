<?php

namespace App\Modules\PlatformFinance;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * DineFlow's profit and loss for a period, in the platform currency.
 *
 * Revenue is earned, not collected: subscription invoices are spread over the days they were served (see Recognition), other
 * invoices count on their issue date, and other income on the date received. Costs count on the date incurred, paid or not.
 * Cash collected is shown beside the profit but never added to it. Net profit is not reported until costs are set up.
 *
 * Every figure here is summed from the records that `records()` lists, so a figure can always be traced to its rows.
 */
class ProfitLoss
{
    /** The lines a figure can be opened on, and what each one lists. */
    public const LINES = ['subscriptions', 'other', 'direct', 'operating', 'cash'];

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

    /**
     * The records behind one line of the report, for the same period. Amounts are what that line counted.
     *
     * @return list<array<string, mixed>>
     */
    public function records(string $line, string $from, string $to): array
    {
        $until = CarbonImmutable::parse($to)->addDay()->toDateString();

        return match ($line) {
            'subscriptions' => $this->subscriptionRecords($from, $to),
            'other' => $this->otherRecords($from, $to, $until),
            'direct', 'operating' => $this->costRecords($line, $from, $to),
            'cash' => $this->cashRecords($from, $until),
            default => [],
        };
    }

    /** @return array{months: list<array<string, mixed>>, totals: array<string, mixed>, cash: array<string, int>, expenses: array<string, int>} */
    private function period(string $from, string $to): array
    {
        $setUp = (new Books)->isSetUp();
        $subscriptionRevenue = Recognition::byMonth($this->subscriptionInvoices($from, $to), $from, $to);

        $otherRevenue = [];
        foreach ($this->otherRevenueRows($from, $to) as $r) {
            $month = substr((string) $r['date'], 0, 7);
            $otherRevenue[$month] = ($otherRevenue[$month] ?? 0) + $r['amount_minor'];
        }

        $direct = [];
        $operating = [];
        $unpaid = 0;
        $paid = 0;
        foreach ($this->costRows($from, $to) as $r) {
            $month = substr((string) $r['date'], 0, 7);
            if ($r['kind'] === 'direct') {
                $direct[$month] = ($direct[$month] ?? 0) + $r['amount_minor'];
            } else {
                $operating[$month] = ($operating[$month] ?? 0) + $r['amount_minor'];
            }
            if ($r['status'] === 'paid') {
                $paid += $r['amount_minor'];
            } else {
                $unpaid += $r['amount_minor'];
            }
        }

        $months = [];
        $cursor = CarbonImmutable::parse($from)->startOfMonth();
        $last = CarbonImmutable::parse($to)->startOfMonth();
        while ($cursor->lessThanOrEqualTo($last)) {
            $key = $cursor->format('Y-m');
            $months[] = $this->line($key, $subscriptionRevenue[$key] ?? 0, $otherRevenue[$key] ?? 0,
                $setUp ? ($direct[$key] ?? 0) : null, $setUp ? ($operating[$key] ?? 0) : null);
            $cursor = $cursor->addMonth();
        }

        $collected = array_sum(array_map(fn (array $r) => $r['sign'] * $r['amount_minor'], $this->cashRows($from, CarbonImmutable::parse($to)->addDay()->toDateString())));

        return [
            'months' => $months,
            'totals' => $this->sum($months, $setUp),
            'cash' => ['collected_minor' => (int) $collected],
            'expenses' => ['incurred_paid_minor' => $paid, 'incurred_unpaid_minor' => $unpaid],
        ];
    }

    /**
     * Subscription invoices for every restaurant with one overlapping the period, so a plan change is seen with its neighbour.
     *
     * @return list<array{id: int, tenant_id: int, total_minor: int, period_start: string, period_end: string, cut_at: ?string}>
     */
    private function subscriptionInvoices(string $from, string $to): array
    {
        $until = CarbonImmutable::parse($to)->addDay()->toDateString();

        return DB::table('platform_invoices as i')->leftJoin('platform_subscriptions as s', 's.id', '=', 'i.subscription_id')
            ->where('i.kind', 'subscription')->where('i.status', '<>', 'void')
            ->whereIn('i.tenant_id', DB::table('platform_invoices')->where('kind', 'subscription')->where('status', '<>', 'void')
                ->where('period_start', '<', $until)->where('period_end', '>', $from)->select('tenant_id'))
            ->get(['i.id', 'i.tenant_id', 'i.total_minor', 'i.period_start', 'i.period_end', 's.status as sub_status', 's.canceled_at'])
            ->map(fn ($r) => ['id' => (int) $r->id, 'tenant_id' => (int) $r->tenant_id, 'total_minor' => (int) $r->total_minor,
                'period_start' => substr((string) $r->period_start, 0, 10), 'period_end' => substr((string) $r->period_end, 0, 10),
                'cut_at' => $r->sub_status === 'canceled' && $r->canceled_at !== null ? substr((string) $r->canceled_at, 0, 10) : null])->all();
    }

    /** @return list<array{date: string, amount_minor: int}> */
    private function otherRevenueRows(string $from, string $to): array
    {
        $until = CarbonImmutable::parse($to)->addDay()->toDateString();
        $rows = [];
        foreach (DB::table('platform_invoices')->where('kind', '<>', 'subscription')->where('status', '<>', 'void')
            ->where('issued_at', '>=', $from)->where('issued_at', '<', $until)->get(['total_minor', 'issued_at']) as $r) {
            $rows[] = ['date' => substr((string) $r->issued_at, 0, 10), 'amount_minor' => (int) $r->total_minor];
        }
        foreach (DB::table('platform_incomes')->where('status', 'posted')->whereBetween('received_on', [$from, $to])->get(['amount_minor', 'received_on']) as $r) {
            $rows[] = ['date' => substr((string) $r->received_on, 0, 10), 'amount_minor' => (int) $r->amount_minor];
        }

        return $rows;
    }

    /** @return list<array{kind: string, status: string, date: string, amount_minor: int}> */
    private function costRows(string $from, string $to): array
    {
        $rows = DB::table('platform_expenses as e')->join('finance_categories as c', 'c.id', '=', 'e.category_id')
            ->where('e.status', '<>', 'void')->whereBetween('e.incurred_on', [$from, $to])
            ->get(['e.amount_minor', 'e.incurred_on', 'e.status', 'c.kind'])
            ->map(fn ($r) => ['kind' => (string) $r->kind, 'status' => (string) $r->status, 'date' => substr((string) $r->incurred_on, 0, 10), 'amount_minor' => (int) $r->amount_minor])->all();

        // Commission is an operating cost on the day its period ends; paid or still owed.
        foreach ($this->commissionEntries($from, $to) as $r) {
            $rows[] = ['kind' => 'operating', 'status' => $r->status === 'paid' ? 'paid' : 'unpaid', 'date' => substr((string) $r->period_to, 0, 10), 'amount_minor' => (int) $r->amount_minor];
        }

        return $rows;
    }

    /** @return list<stdClass> commission entries whose period ended in the window */
    private function commissionEntries(string $from, string $to): array
    {
        return DB::table('platform_commission_entries as e')->join('platform_commission_agreements as a', 'a.id', '=', 'e.agreement_id')
            ->whereBetween('e.period_to', [$from, $to])->get(['e.id', 'e.amount_minor', 'e.period_to', 'e.status', 'e.period_from', 'a.recipient'])->all();
    }

    /**
     * Cash in and out of the period: payments count plus, refunds minus.
     *
     * @return list<array{sign: int, amount_minor: int}>
     */
    private function cashRows(string $from, string $until): array
    {
        $rows = [];
        foreach (DB::table('platform_payments')->where('is_test', false)->whereBetween('received_at', [$from, $until])->get(['amount_minor']) as $r) {
            $rows[] = ['sign' => 1, 'amount_minor' => (int) $r->amount_minor];
        }
        foreach (DB::table('platform_refunds')->whereBetween('refunded_at', [$from, $until])->get(['amount_minor']) as $r) {
            $rows[] = ['sign' => -1, 'amount_minor' => (int) $r->amount_minor];
        }

        return $rows;
    }

    /** @return list<array<string, mixed>> */
    private function subscriptionRecords(string $from, string $to): array
    {
        $earned = Recognition::byInvoice($this->subscriptionInvoices($from, $to), $from, $to);
        $ids = array_keys(array_filter($earned, fn (int $v) => $v !== 0));
        if ($ids === []) {
            return [];
        }

        return DB::table('platform_invoices as i')->join('tenants as t', 't.id', '=', 'i.tenant_id')->whereIn('i.id', $ids)
            ->orderBy('i.period_start')->get(['i.id', 'i.number', 'i.public_id', 'i.total_minor', 'i.period_start', 'i.period_end', 't.name as restaurant'])
            ->map(fn ($r) => ['type' => 'invoice', 'id' => $r->public_id, 'number' => $r->number, 'label' => $r->restaurant,
                'period_start' => substr((string) $r->period_start, 0, 10), 'period_end' => substr((string) $r->period_end, 0, 10),
                'invoice_total_minor' => (int) $r->total_minor, 'amount_minor' => $earned[(int) $r->id]])->values()->all();
    }

    /** @return list<array<string, mixed>> */
    private function otherRecords(string $from, string $to, string $until): array
    {
        $invoices = DB::table('platform_invoices as i')->join('tenants as t', 't.id', '=', 'i.tenant_id')->where('i.kind', '<>', 'subscription')
            ->where('i.status', '<>', 'void')->where('i.issued_at', '>=', $from)->where('i.issued_at', '<', $until)
            ->get(['i.public_id', 'i.number', 'i.kind', 'i.total_minor', 'i.issued_at', 't.name as restaurant'])
            ->map(fn ($r) => ['type' => 'invoice', 'id' => $r->public_id, 'number' => $r->number, 'label' => $r->restaurant.' · '.$r->kind,
                'date' => substr((string) $r->issued_at, 0, 10), 'amount_minor' => (int) $r->total_minor]);
        $incomes = DB::table('platform_incomes as n')->join('finance_categories as c', 'c.id', '=', 'n.category_id')->where('n.status', 'posted')
            ->whereBetween('n.received_on', [$from, $to])->get(['n.id', 'n.description', 'n.received_on', 'n.amount_minor', 'c.name as category'])
            ->map(fn ($r) => ['type' => 'income', 'id' => (string) $r->id, 'number' => null, 'label' => $r->description.' · '.$r->category,
                'date' => substr((string) $r->received_on, 0, 10), 'amount_minor' => (int) $r->amount_minor]);

        return $invoices->concat($incomes)->sortBy('date')->values()->all();
    }

    /** @return list<array<string, mixed>> */
    private function costRecords(string $line, string $from, string $to): array
    {
        $expenses = DB::table('platform_expenses as e')->join('finance_categories as c', 'c.id', '=', 'e.category_id')
            ->where('e.status', '<>', 'void')->whereBetween('e.incurred_on', [$from, $to])->where('c.kind', $line === 'direct' ? 'direct' : 'operating')
            ->orderBy('e.incurred_on')->get(['e.id', 'e.description', 'e.vendor', 'e.amount_minor', 'e.incurred_on', 'e.status', 'c.name as category'])
            ->map(fn ($r) => ['type' => 'expense', 'id' => (string) $r->id, 'number' => null, 'label' => $r->category.' · '.($r->vendor ? $r->vendor.' · ' : '').$r->description,
                'date' => substr((string) $r->incurred_on, 0, 10), 'amount_minor' => (int) $r->amount_minor, 'status' => $r->status]);

        if ($line === 'direct') {
            return $expenses->values()->all();
        }

        $commission = collect($this->commissionEntries($from, $to))->map(fn ($r) => ['type' => 'commission', 'id' => (string) $r->id, 'number' => null,
            'label' => 'Commission · '.$r->recipient.' · '.substr((string) $r->period_from, 0, 10).' to '.substr((string) $r->period_to, 0, 10),
            'date' => substr((string) $r->period_to, 0, 10), 'amount_minor' => (int) $r->amount_minor, 'status' => $r->status === 'paid' ? 'paid' : 'unpaid']);

        return $expenses->concat($commission)->sortBy('date')->values()->all();
    }

    /** @return list<array<string, mixed>> */
    private function cashRecords(string $from, string $until): array
    {
        $rows = DB::table('platform_payments as p')->join('platform_invoices as i', 'i.id', '=', 'p.invoice_id')
            ->where('p.is_test', false)->whereBetween('p.received_at', [$from, $until])
            ->get(['p.public_id', 'p.amount_minor', 'p.received_at', 'p.method', 'i.number'])
            ->map(fn ($r) => ['type' => 'payment', 'id' => $r->public_id, 'number' => $r->number, 'label' => 'Payment · '.$r->method,
                'date' => substr((string) $r->received_at, 0, 10), 'amount_minor' => (int) $r->amount_minor])->all();
        $refunds = DB::table('platform_refunds as r')->join('platform_invoices as i', 'i.id', '=', 'r.invoice_id')
            ->whereBetween('r.refunded_at', [$from, $until])
            ->get(['r.id', 'r.amount_minor', 'r.refunded_at', 'r.reason', 'i.number'])
            ->map(fn ($r) => ['type' => 'refund', 'id' => (string) $r->id, 'number' => $r->number, 'label' => 'Refund · '.$r->reason,
                'date' => substr((string) $r->refunded_at, 0, 10), 'amount_minor' => -(int) $r->amount_minor])->all();

        return collect($rows)->concat($refunds)->sortBy('date')->values()->all();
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
