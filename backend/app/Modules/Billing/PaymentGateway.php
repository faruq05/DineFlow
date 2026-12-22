<?php

namespace App\Modules\Billing;

use App\Modules\Billing\Models\Payment;

/** An online payment provider. Money goes to the restaurant's own account, never through DineFlow. */
interface PaymentGateway
{
    /**
     * Opens a payment with the provider.
     *
     * @return array{ref: string, url: ?string} the provider's reference, and the page to send the guest to (none for the test gateway)
     */
    public function start(Payment $payment, string $returnUrl): array;

    /**
     * Server-side check of what happened. A browser redirect is never proof.
     *
     * @param  array<string, mixed>  $callback
     * @return 'paid'|'failed'|'pending'
     */
    public function verify(Payment $payment, array $callback): string;

    public function refund(Payment $payment): void;

    public function isTest(): bool;
}
