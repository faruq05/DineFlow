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
     * @param  list<array{id: int, tenant_id: int, total_minor: int, period_start: string, period_end: string}>  $invoices  Y-m-d dates, not void
     * @return array<string, int> month (YYYY-MM) => minor units earned in that month, counting only days from $from to $to (Y-m-d)
     */
    public static function byMonth(array $invoices, string $from, string $to): array
    {
        $byTenant = [];
        foreach ($invoices as $invoice) {
            $byTenant[$invoice['tenant_id']][] = $invoice;
        }

        $months = [];
        foreach ($byTenant as $list) {
            usort($list, fn (array $a, array $b) => [$a['period_start'], $a['id']] <=> [$b['period_start'], $b['id']]);
            foreach ($list as $i => $invoice) {
                $start = $invoice['period_start'];
                $end = $invoice['period_end'];
                // The next period for this restaurant takes over from the day it starts.
                if (isset($list[$i + 1]) && $list[$i + 1]['period_start'] < $end) {
                    $end = max($start, $list[$i + 1]['period_start']);
                }
                foreach (self::spread((int) $invoice['total_minor'], $start, $end, $from, $to) as $day => $amount) {
                    $month = substr($day, 0, 7);
                    $months[$month] = ($months[$month] ?? 0) + $amount;
                }
            }
        }
        ksort($months);

        return $months;
    }

    /**
     * Shares one total over the days from $start up to $end (exclusive), keeping only days inside $from..$to.
     * Whole minor units only: the remainder goes to the first days, so the shares add up to the total exactly.
     *
     * @return array<string, int> day (Y-m-d) => minor units
     */
    private static function spread(int $total, string $start, string $end, string $from, string $to): array
    {
        $startDay = CarbonImmutable::parse($start, 'UTC');
        $days = (int) round($startDay->diffInDays(CarbonImmutable::parse($end, 'UTC'), false));

        if ($days <= 0) {
            // A period cut off the day it starts earns its whole total that day, so nothing is lost.
            $day = $startDay->toDateString();

            return $day >= $from && $day <= $to ? [$day => $total] : [];
        }

        $base = intdiv($total, $days);
        $extra = $total % $days;
        $out = [];
        for ($k = 0; $k < $days; $k++) {
            $day = $startDay->addDays($k)->toDateString();
            if ($day < $from || $day > $to) {
                continue;
            }
            $out[$day] = $base + ($k < $extra ? 1 : 0);
        }

        return $out;
    }
}
