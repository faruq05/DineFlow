<?php

namespace App\Modules\PlatformFinance\Payments;

use stdClass;

/**
 * How a restaurant pays a DineFlow invoice online. One implementation per provider; the payment flow never knows which.
 * A provider only starts a payment and later says whether it was paid. The books are changed by PaymentFlow, never here.
 */
interface PlatformPaymentGateway
{
    public function name(): string;

    /** True for a gateway that moves no real money. Its payments are flagged and kept out of cash figures. */
    public function isTest(): bool;

    /** Starts a payment and returns the address where the payer completes it. */
    public function initiate(string $reference, int $amountMinor, string $currency, string $returnUrl): string;

    /** Asks the provider (not the browser) what happened: 'paid', 'failed' or 'pending'. */
    public function verify(stdClass $attempt): string;
}
