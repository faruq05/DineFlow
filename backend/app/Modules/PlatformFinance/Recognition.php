<?php

namespace App\Modules\PlatformFinance;

use Carbon\CarbonImmutable;

/**
 * Turns subscription invoices into earned revenue, day by day. An invoice's total is spread evenly over the days it governs.
 * When a restaurant changes plan part way through a period, the newer invoice governs from its own start date and the older
 * one stops there. So every day counts once, and every invoice's total is recognised in full.
 */
class Recognition
{
    /**
     * Minor units earned per month. Invoices are not void and use Y-m-d dates; cut_at is the day an immediate cancellation took effect, or null.
     *
     * @param  list<array{id: int, tenant_id: int, total_minor: int, period_start: string, period_end: string, cut_at: ?string}>  $invoices
     * @return array<string, int> month (YYYY-MM) => minor units earned in that month, counting only days from $from to $to (Y-m-d)
     */
    public static function byMonth(array $invoices, string $from, string $to): array
    {
        $months = [];
        foreach (self::dailyByInvoice($invoices, $from, $to) as $days) {
            foreach ($days as $day => $amount) {
                $month = substr($day, 0, 7);
                $months[$month] = ($months[$month] ?? 0) + $amount;
            }
        }
        ksort($months);

        return $months;
    }

    /**
     * What each invoice earned inside the window, by invoice id. The drill-down lists these same invoices.
     *
     * @return array<int, int> invoice id => minor units earned in $from..$to
     */
    public static function byInvoice(array $invoices, string $from, string $to): array
    {
        $out = [];
        foreach (self::dailyByInvoice($invoices, $from, $to) as $id => $days) {
            $out[$id] = array_sum($days);
        }

        return $out;
    }

    /**
     * @return array<int, array<string, int>> invoice id => (day => minor units earned that day)
     */
    private static function dailyByInvoice(array $invoices, string $from, string $to): array
    {
        $byTenant = [];
        foreach ($invoices as $invoice) {
            $byTenant[$invoice['tenant_id']][] = $invoice;
        }

        $out = [];
        foreach ($byTenant as $list) {
            usort($list, fn (array $a, array $b) => [$a['period_start'], $a['id']] <=> [$b['period_start'], $b['id']]);
            foreach ($list as $i => $invoice) {
                $start = $invoice['period_start'];
                $stop = $invoice['period_end'];
                // The next period for this restaurant takes over from the day it starts (a plan change clips the old one).
                if (isset($list[$i + 1]) && $list[$i + 1]['period_start'] < $stop) {
                    $stop = max($start, $list[$i + 1]['period_start']);
                }
                // An immediate cancellation stops service on the day it took effect.
                if ($invoice['cut_at'] !== null && $invoice['cut_at'] < $stop) {
                    $stop = max($start, $invoice['cut_at']);
                }
                $out[$invoice['id']] = self::spread((int) $invoice['total_minor'], $start, $invoice['period_end'], $stop, $from, $to);
            }
        }

        return $out;
    }

    /**
     * The total is shared over the days of the whole paid period, and only the days up to $stop are earned.
     * A cut-off period therefore never earns more than the service it delivered: the rest stays unearned (deferred).
     * Whole minor units only: the remainder goes to the first days, so the shares of a full period add up to the total exactly.
     *
     * @return array<string, int> day (Y-m-d) => minor units earned that day
     */
    private static function spread(int $total, string $start, string $end, string $stop, string $from, string $to): array
    {
        $startDay = CarbonImmutable::parse($start, 'UTC');
        $fullDays = (int) round($startDay->diffInDays(CarbonImmutable::parse($end, 'UTC'), false));
        $earnedDays = (int) round($startDay->diffInDays(CarbonImmutable::parse($stop, 'UTC'), false));
        if ($fullDays <= 0 || $earnedDays <= 0) {
            return [];
        }

        $base = intdiv($total, $fullDays);
        $extra = $total % $fullDays;
        $out = [];
        for ($k = 0; $k < $earnedDays; $k++) {
            $day = $startDay->addDays($k)->toDateString();
            if ($day < $from || $day > $to) {
                continue;
            }
            $out[$day] = $base + ($k < $extra ? 1 : 0);
        }

        return $out;
    }
}
