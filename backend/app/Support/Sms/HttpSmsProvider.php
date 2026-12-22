<?php

namespace App\Support\Sms;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/**
 * A gateway that takes an HTTP call, which most Bangladesh SMS sellers do. The address, key, sender ID and the names of
 * the four fields come from the platform's settings, so switching seller needs no code.
 */
class HttpSmsProvider implements SmsProvider
{
    /** @param  array{url: ?string, api_key: ?string, sender_id: ?string, format: string, fields: array{key: string, sender: string, to: string, message: string}, success_text: string}  $config */
    public function __construct(private readonly array $config) {}

    public function send(string $phone, string $message): void
    {
        ['url' => $url, 'api_key' => $key, 'sender_id' => $sender, 'format' => $format, 'fields' => $f] = $this->config;
        if (! $url || ! $key) {
            throw new SmsFailed('SMS is not set up: add the gateway address and API key in the platform settings.');
        }
        $data = array_filter([$f['key'] => $key, $f['sender'] => $sender, $f['to'] => $phone, $f['message'] => $message], fn ($v) => $v !== null && $v !== '');
        $http = Http::timeout(10)->connectTimeout(5)->withoutRedirecting();
        try {
            $res = match ($format) {
                'query' => $http->get($url, $data),
                'form' => $http->asForm()->post($url, $data),
                default => $http->asJson()->post($url, $data),
            };
        } catch (ConnectionException) {
            // Not chained: the client's message holds the full address, which may carry the key.
            throw new SmsFailed('The SMS gateway could not be reached.');
        }
        $expected = $this->config['success_text'];
        if (! $res->successful() || ($expected !== '' && ! str_contains($res->body(), $expected))) {
            throw new SmsFailed('The SMS gateway did not accept the message.');
        }
    }

    public function isMock(): bool
    {
        return false;
    }
}
