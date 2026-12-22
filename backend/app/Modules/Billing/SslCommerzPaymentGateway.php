<?php

namespace App\Modules\Billing;

use App\Modules\Billing\Models\Payment;
use App\Modules\Billing\Models\PaymentAccount;
use App\Support\SslCommerz\SslCommerzFailed;
use Illuminate\Validation\ValidationException;

/** The restaurant's own SSLCommerz store. */
final class SslCommerzPaymentGateway implements PaymentGateway
{
    public function __construct(private readonly PaymentAccount $account) {}

    public function start(Payment $payment, string $returnUrl): array
    {
        if ($payment->currency !== 'BDT') {
            throw ValidationException::withMessages(['payment' => ['Online payment works in BDT only.']]);
        }
        $ref = 'DFP-'.$payment->public_id;
        $api = rtrim((string) config('app.url'), '/').'/api/v1/webhooks/sslcommerz';
        try {
            $url = $this->account->client()->checkout($ref, $payment->amount_minor, $payment->currency, $api.'/return', $api.'/ipn', '01700000000', 'Restaurant bill');
        } catch (SslCommerzFailed) {
            throw ValidationException::withMessages(['payment' => ['Online payment is not working right now. Please pay with cash.']]);
        }

        return ['ref' => $ref, 'url' => $url];
    }

    public function verify(Payment $payment, array $callback): string
    {
        try {
            $result = $this->account->client()->status((string) $payment->provider_ref, $payment->amount_minor, $payment->currency, is_string($callback['val_id'] ?? null) ? $callback['val_id'] : null);
        } catch (SslCommerzFailed) {
            return 'pending';
        }
        if ($result['txn'] !== null) {
            $payment->provider_txn = $result['txn'];
        }

        return $result['state'];
    }

    public function refund(Payment $payment): void
    {
        // Saying "refunded" without having sent money back would be worse than refusing.
        abort(409, 'Refund online payments from your SSLCommerz merchant panel. Automatic refunds are not connected yet.');
    }

    public function isTest(): bool
    {
        return false;
    }
}
