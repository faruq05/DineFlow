<?php

namespace App\Modules\Billing;

use App\Modules\Billing\Models\Payment;

/** An online payment provider. Money goes to the restaurant's own account, never through DineFlow. */
interface PaymentGateway
{
    /** Opens a payment with the provider and returns its reference. */
    public function start(Payment $payment): string;

    /**
     * Server-side check that the money really arrived. A browser redirect is never proof.
     *
     * @param  array<string, mixed>  $callback
     */
    public function verify(Payment $payment, array $callback): bool;

    public function refund(Payment $payment): void;

    public function isTest(): bool;
}
