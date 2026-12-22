<?php

namespace App\Modules\PlatformFinance\Payments;

use App\Modules\Platform\CredentialSlots;
use App\Support\SslCommerz\Client;
use App\Support\SslCommerz\SslCommerzFailed;
use Illuminate\Support\Facades\DB;
use stdClass;

/** DineFlow's own SSLCommerz store, from the platform's credential slots. Refuses to start until they are filled. */
class SslcommerzPlatformGateway implements PlatformPaymentGateway
{
    public function name(): string
    {
        return 'sslcommerz';
    }

    /** A sandbox store moves no money, so its payments stay out of the cash figures. */
    public function isTest(): bool
    {
        return (bool) DB::table('platform_credentials')->where('provider', 'sslcommerz')->where('name', 'store_password')->value('is_test');
    }

    public function initiate(string $reference, int $amountMinor, string $currency, string $returnUrl): string
    {
        $api = rtrim((string) config('app.url'), '/').'/api/v1/webhooks/sslcommerz';
        try {
            return $this->client()->checkout($reference, $amountMinor, $currency, $api.'/return', $api.'/ipn', '01700000000', 'DineFlow subscription');
        } catch (SslCommerzFailed $e) {
            throw new PaymentUnavailable($e->getMessage());
        }
    }

    public function verify(stdClass $attempt): string
    {
        try {
            return $this->client()->status((string) $attempt->reference, (int) $attempt->amount_minor, (string) $attempt->currency)['state'];
        } catch (SslCommerzFailed $e) {
            throw new PaymentUnavailable($e->getMessage());
        }
    }

    private function client(): Client
    {
        $id = CredentialSlots::value('sslcommerz', 'store_id');
        $password = CredentialSlots::value('sslcommerz', 'store_password');
        if ($id === null || $password === null) {
            throw new PaymentUnavailable('SSLCommerz is chosen but its store ID and password are not filled in yet.');
        }

        return new Client($id, $password, $this->isTest());
    }
}
