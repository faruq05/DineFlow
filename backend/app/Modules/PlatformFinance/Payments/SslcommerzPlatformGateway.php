<?php

namespace App\Modules\PlatformFinance\Payments;

use stdClass;

/**
 * SSLCommerz, to be connected once DineFlow has its credentials. Until then it refuses to start a payment, so nothing
 * can look paid by accident. The calls (create session, validate transaction) belong in initiate() and verify().
 */
class SslcommerzPlatformGateway implements PlatformPaymentGateway
{
    public function name(): string
    {
        return 'sslcommerz';
    }

    public function isTest(): bool
    {
        return false;
    }

    public function initiate(string $reference, int $amountMinor, string $currency, string $returnUrl): string
    {
        throw new PaymentUnavailable('SSLCommerz is chosen but not connected yet. Ask DineFlow staff to finish setting it up.');
    }

    public function verify(stdClass $attempt): string
    {
        throw new PaymentUnavailable('SSLCommerz is chosen but not connected yet.');
    }
}
