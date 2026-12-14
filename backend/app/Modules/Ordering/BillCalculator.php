<?php

namespace App\Modules\Ordering;

use App\Support\Money\Money;

/**
 * Pure bill maths, no I/O. Each restaurant sets up its own charges (VAT, service charge,
 * duty, anything else). They are applied in order: "food" charges are a share of the food
 * subtotal, "running" charges are a share of the subtotal plus every charge above them.
 */
final class BillCalculator
{
    /**
     * @param  list<array{name: string, rate_bps: int, on: string}>  $charges
     * @param  int  $discountMinor  taken off the food before any charge is worked out
     * @return array{subtotal: int, discount?: int, charges: list<array{name: string, rate_bps: int, amount: int}>, total: int}
     */
    public static function totals(int $subtotalMinor, string $currency, array $charges, int $discountMinor = 0): array
    {
        $discount = max(0, min($discountMinor, $subtotalMinor));
        $subtotal = Money::of($subtotalMinor - $discount, $currency);
        $running = $subtotal;
        $lines = [];
        foreach ($charges as $charge) {
            $amount = ($charge['on'] === 'running' ? $running : $subtotal)->percent((int) $charge['rate_bps']);
            $running = $running->add($amount);
            $lines[] = ['name' => $charge['name'], 'rate_bps' => (int) $charge['rate_bps'], 'amount' => $amount->amount];
        }

        return ['subtotal' => $subtotalMinor, ...($discount ? ['discount' => $discount] : []), 'charges' => $lines, 'total' => $running->amount];
    }

    /**
     * Adds up the charge lines of several orders, keeping different rates apart.
     *
     * @param  iterable<list<array{name: string, rate_bps: int, amount: int}>|null>  $orders
     * @return list<array{name: string, rate_bps: int, amount: int}>
     */
    public static function combine(iterable $orders): array
    {
        $sum = [];
        foreach ($orders as $lines) {
            foreach ($lines ?? [] as $line) {
                $key = $line['name'].'|'.$line['rate_bps'];
                $sum[$key] ??= ['name' => $line['name'], 'rate_bps' => (int) $line['rate_bps'], 'amount' => 0];
                $sum[$key]['amount'] += (int) $line['amount'];
            }
        }

        return array_values($sum);
    }
}
