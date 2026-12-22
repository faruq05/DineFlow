<?php

namespace App\Modules\Platform;

use Illuminate\Support\Facades\DB;

/**
 * The secrets DineFlow can be given, as named empty slots. Staff fill them in Settings when they have real accounts;
 * values are encrypted by the Vault and never returned. No real value belongs in the repository.
 */
class CredentialSlots
{
    /** @return array<string, array{label: string, fields: array<string, string>}> */
    public static function catalog(): array
    {
        return [
            'sslcommerz' => ['label' => 'SSLCommerz (online payments)', 'fields' => ['store_id' => 'Store ID', 'store_password' => 'Store password']],
            'sms' => ['label' => 'SMS gateway', 'fields' => ['api_url' => 'API address', 'api_key' => 'API key', 'sender_id' => 'Sender ID']],
            'whatsapp' => ['label' => 'WhatsApp Business', 'fields' => [
                'phone_number_id' => 'Phone number ID', 'business_account_id' => 'Business account ID', 'access_token' => 'Access token',
                'app_secret' => 'App secret', 'verify_token' => 'Webhook verify token',
            ]],
            'smtp' => ['label' => 'Email server (SMTP)', 'fields' => [
                'host' => 'Host', 'port' => 'Port', 'username' => 'User name', 'password' => 'Password', 'from_address' => 'From address',
            ]],
            'gemini' => ['label' => 'Google Gemini (AI waiter)', 'fields' => ['api_key' => 'API key']],
            'groq' => ['label' => 'Groq (AI waiter)', 'fields' => ['api_key' => 'API key']],
            'openai' => ['label' => 'OpenAI (AI waiter)', 'fields' => ['api_key' => 'API key']],
            'compatible' => ['label' => 'Self-hosted AI server', 'fields' => ['api_key' => 'API key']],
        ];
    }

    /** One stored value in the clear, for the code that talks to the provider. Null when unset or unreadable. */
    public static function value(string $provider, string $name): ?string
    {
        $payload = DB::table('platform_credentials')->where('provider', $provider)->where('name', $name)->where('is_active', true)->value('payload');

        return $payload === null || ! Vault::ready() ? null : Vault::open((string) $payload);
    }
}
