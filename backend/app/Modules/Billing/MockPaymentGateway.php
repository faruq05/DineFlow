<?php

namespace App\Modules\Billing;

use App\Modules\Billing\Models\Payment;
use Illuminate\Support\Str;

/** Test gateway: no money moves. ProviderGuard refuses it when APP_ENV=production. */
final class MockPaymentGateway implements PaymentGateway
{
    public function start(Payment $payment): string
    {
        return 'mock_'.Str::lower((string) Str::ulid());
    }

    public function verify(Payment $payment, array $callback): bool
    {
        return str_starts_with((string) $payment->provider_ref, 'mock_') && ($callback['outcome'] ?? null) === 'success';
    }

    public function refund(Payment $payment): void
    {
        // Nothing to send back: no money moved.
    }

    public function isTest(): bool
    {
        return true;
    }
}
