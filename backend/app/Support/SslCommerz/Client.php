<?php

namespace App\Support\SslCommerz;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/**
 * SSLCommerz v4: open a checkout, then ask SSLCommerz what really happened. Paths and the IPN signature follow
 * SSLCommerz's own SDK (github.com/sslcommerz/SSLCommerz-Laravel). Run it against a sandbox store before going live.
 */
class Client
{
    public function __construct(
        private readonly string $storeId,
        private readonly string $password,
        private readonly bool $sandbox,
    ) {}

    /** Opens a checkout and returns the page where the payer completes it. */
    public function checkout(string $tranId, int $amountMinor, string $currency, string $returnUrl, string $ipnUrl, string $phone, string $product): string
    {
        $res = $this->call('post', '/gwprocess/v4/api.php', [
            'store_id' => $this->storeId, 'store_passwd' => $this->password, 'tran_id' => $tranId,
            'total_amount' => number_format($amountMinor / 100, 2, '.', ''), 'currency' => $currency,
            'success_url' => $returnUrl, 'fail_url' => $returnUrl, 'cancel_url' => $returnUrl, 'ipn_url' => $ipnUrl,
            'cus_name' => 'Guest', 'cus_email' => 'guest@example.com', 'cus_phone' => $phone,
            'cus_add1' => 'Dhaka', 'cus_city' => 'Dhaka', 'cus_country' => 'Bangladesh',
            'shipping_method' => 'NO', 'product_name' => $product, 'product_category' => 'service', 'product_profile' => 'general',
        ]);
        $url = $res['GatewayPageURL'] ?? null;
        if (($res['status'] ?? null) !== 'SUCCESS' || ! is_string($url) || $url === '') {
            throw new SslCommerzFailed('SSLCommerz did not open the payment. Check the store ID and password.');
        }

        return $url;
    }

    /**
     * What SSLCommerz says about one payment.
     *
     * @return array{state: 'paid'|'failed'|'pending', txn: ?string}
     */
    public function status(string $tranId, int $amountMinor, string $currency, ?string $valId = null): array
    {
        if ($valId !== null && $valId !== '') {
            $rows = [$this->call('get', '/validator/api/validationserverAPI.php', ['val_id' => $valId, 'v' => 1] + $this->auth())];
        } else {
            $res = $this->call('get', '/validator/api/merchantTransIDvalidationAPI.php', ['tran_id' => $tranId] + $this->auth());
            $rows = array_values(array_filter((array) ($res['element'] ?? []), 'is_array'));
        }

        $failed = $rows !== [];
        foreach ($rows as $row) {
            $status = (string) ($row['status'] ?? '');
            if (in_array($status, ['VALID', 'VALIDATED'], true) && ($row['tran_id'] ?? null) === $tranId
                && (int) round(((float) ($row['currency_amount'] ?? $row['amount'] ?? 0)) * 100) === $amountMinor
                && ($row['currency_type'] ?? $currency) === $currency
                && (string) ($row['risk_level'] ?? '0') !== '1') {
                return ['state' => 'paid', 'txn' => isset($row['bank_tran_id']) ? (string) $row['bank_tran_id'] : null];
            }
            $failed = $failed && in_array($status, ['FAILED', 'CANCELLED', 'EXPIRED'], true) && ($row['tran_id'] ?? $tranId) === $tranId;
        }

        return ['state' => $failed ? 'failed' : 'pending', 'txn' => null];
    }

    /** True when SSLCommerz accepts the store ID and password. */
    public function accepts(): bool
    {
        $res = $this->call('get', '/validator/api/merchantTransIDvalidationAPI.php', ['tran_id' => 'DF-CONNECTION-TEST'] + $this->auth());

        return ($res['APIConnect'] ?? null) === 'DONE';
    }

    /** @param  array<string, mixed>  $post  an IPN: is it signed with this store's password? */
    public function signed(array $post): bool
    {
        $sign = $post['verify_sign'] ?? null;
        $keys = $post['verify_key'] ?? null;
        if (! is_string($sign) || ! is_string($keys) || $keys === '') {
            return false;
        }
        $data = ['store_passwd' => md5($this->password)];
        foreach (explode(',', $keys) as $key) {
            $value = $post[$key] ?? '';
            $data[$key] = is_scalar($value) ? (string) $value : '';
        }
        ksort($data);
        $pairs = [];
        foreach ($data as $key => $value) {
            $pairs[] = $key.'='.$value;
        }

        return hash_equals(md5(implode('&', $pairs)), $sign);
    }

    /** @return array<string, string> */
    private function auth(): array
    {
        return ['store_id' => $this->storeId, 'store_passwd' => $this->password, 'format' => 'json'];
    }

    /**
     * @param  'get'|'post'  $method
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function call(string $method, string $path, array $data): array
    {
        $url = ($this->sandbox ? 'https://sandbox.sslcommerz.com' : 'https://securepay.sslcommerz.com').$path;
        $http = Http::timeout(15)->connectTimeout(5)->withoutRedirecting();
        try {
            $res = $method === 'post' ? $http->asForm()->post($url, $data) : $http->get($url, $data);
        } catch (ConnectionException) {
            // Not chained: the client's message holds the full address, which carries the password.
            throw new SslCommerzFailed('SSLCommerz could not be reached.');
        }
        if (! $res->successful() || ! is_array($res->json())) {
            throw new SslCommerzFailed('SSLCommerz did not give a usable answer.');
        }

        return $res->json();
    }
}
