<?php

namespace App\Modules\Ordering;

use App\Support\Money\Money;

/**
 * Pure bill maths, no I/O. Service charge and supplementary duty are each worked
 * out on the food subtotal, then tax on (subtotal + service charge + duty).
 * Rates come from restaurant settings.
 */
final class BillCalculator
{
    /** @return array{subtotal: int, service_charge: int, duty: int, tax: int, total: int} */
    public static function totals(int $subtotalMinor, string $currency, int $serviceBps, int $taxBps, int $dutyBps = 0): array
    {
        $subtotal = Money::of($subtotalMinor, $currency);
        $service = $subtotal->percent($serviceBps);
        $duty = $subtotal->percent($dutyBps);
        $tax = $subtotal->add($service)->add($duty)->percent($taxBps);

        return [
            'subtotal' => $subtotal->amount,
            'service_charge' => $service->amount,
            'duty' => $duty->amount,
            'tax' => $tax->amount,
            'total' => $subtotal->add($service)->add($duty)->add($tax)->amount,
        ];
    }
}
