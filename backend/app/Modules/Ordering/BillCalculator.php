<?php

namespace App\Modules\Ordering;

use App\Support\Money\Money;

/**
 * Pure bill maths, no I/O. Order of calculation: service charge on subtotal,
 * then tax on (subtotal + service charge). Rates come from restaurant settings.
 */
final class BillCalculator
{
    /** @return array{subtotal: int, service_charge: int, tax: int, total: int} */
    public static function totals(int $subtotalMinor, string $currency, int $serviceBps, int $taxBps): array
    {
        $subtotal = Money::of($subtotalMinor, $currency);
        $service = $subtotal->percent($serviceBps);
        $tax = $subtotal->add($service)->percent($taxBps);

        return [
            'subtotal' => $subtotal->amount,
            'service_charge' => $service->amount,
            'tax' => $tax->amount,
            'total' => $subtotal->add($service)->add($tax)->amount,
        ];
    }
}
