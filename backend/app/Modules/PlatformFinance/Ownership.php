<?php

namespace App\Modules\PlatformFinance;

use Illuminate\Support\Facades\DB;

/**
 * Who owns DineFlow and how much, read from the share ledger. Shares are never stored as a balance on the holder:
 * a holding is the sum of the ledger rows that were dated on or before the day asked about.
 */
class Ownership
{
    /**
     * Shares held by each shareholder on a day, holders with shares only.
     *
     * @return array<int, int> shareholder id => shares
     */
    public static function holdingsOn(string $asOf): array
    {
        $rows = DB::table('platform_share_transactions')->where('transacted_on', '<=', $asOf)
            ->selectRaw("shareholder_id, sum(case when type = 'transfer_out' then -shares else shares end) as held")
            ->groupBy('shareholder_id')->get();

        $out = [];
        foreach ($rows as $r) {
            if ((int) $r->held > 0) {
                $out[(int) $r->shareholder_id] = (int) $r->held;
            }
        }
        ksort($out);

        return $out;
    }

    /**
     * Splits an amount in whole minor units by shares. Each holder gets the floor of their exact share, and the
     * leftover units go to the largest fractions first (ties to the lower shareholder id), so the parts add up exactly.
     *
     * @param  array<int, int>  $holdings  shareholder id => shares (positive)
     * @return array<int, int> shareholder id => minor units
     */
    public static function split(int $amount, array $holdings): array
    {
        $total = array_sum($holdings);
        if ($total <= 0 || $amount <= 0) {
            return [];
        }

        $parts = [];
        $fractions = [];
        foreach ($holdings as $id => $shares) {
            $exact = $amount * $shares;
            $parts[$id] = intdiv($exact, $total);
            $fractions[$id] = $exact % $total;
        }

        $left = $amount - array_sum($parts);
        $order = array_keys($fractions);
        usort($order, fn (int $a, int $b) => [$fractions[$b], $a] <=> [$fractions[$a], $b]);
        foreach (array_slice($order, 0, $left) as $id) {
            $parts[$id]++;
        }

        ksort($parts);

        return $parts;
    }
}
