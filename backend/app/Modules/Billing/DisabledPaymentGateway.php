<?php

namespace App\Modules\Billing;

use App\Modules\Billing\Models\Payment;

/** PAYMENT_DRIVER=none: pay at the restaurant only, until a real gateway has credentials. */
final class DisabledPaymentGateway implements PaymentGateway
{
    public function start(Payment $payment, string $returnUrl): array
    {
        abort(404, 'Online payment is not available. Please pay at the restaurant.');
    }

    public function verify(Payment $payment, array $callback): string
    {
        return 'failed';
    }

    public function refund(Payment $payment): void
    {
        abort(409, 'No online payment provider is set up, so this cannot be refunded here.');
    }

    public function isTest(): bool
    {
        return false;
    }
}
