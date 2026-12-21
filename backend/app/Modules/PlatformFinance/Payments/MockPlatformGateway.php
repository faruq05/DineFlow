<?php

namespace App\Modules\PlatformFinance\Payments;

use stdClass;

/** A pretend provider for development. The "payer" presses Pay or Fail on a test screen; nothing real is charged. */
class MockPlatformGateway implements PlatformPaymentGateway
{
    public function name(): string
    {
        return 'mock';
    }

    public function isTest(): bool
    {
        return true;
    }

    public function initiate(string $reference, int $amountMinor, string $currency, string $returnUrl): string
    {
        return $returnUrl;
    }

    public function verify(stdClass $attempt): string
    {
        return match ($attempt->gateway_state) {
            'paid' => 'paid',
            'failed' => 'failed',
            default => 'pending',
        };
    }
}
