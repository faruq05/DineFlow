<?php

namespace App\Modules\Platform;

use Illuminate\Support\Facades\DB;

/** Platform-wide settings. Only the keys listed here exist; each has a default and a rule. */
class PlatformSettings
{
    /** @return array<string, array{default: string, rule: list<string>, label: string}> */
    public static function definitions(): array
    {
        return [
            'company_name' => ['default' => 'DineFlow', 'rule' => ['string', 'max:120'], 'label' => 'Company name on invoices'],
            'payment_provider' => ['default' => 'mock', 'rule' => ['in:mock,sslcommerz'], 'label' => 'Online payment provider'],
            'sms_provider' => ['default' => 'mock', 'rule' => ['in:mock,gateway'], 'label' => 'SMS provider'],
            'whatsapp_provider' => ['default' => 'mock', 'rule' => ['in:mock,cloud_api'], 'label' => 'WhatsApp provider'],
            // How the SMS gateway wants its call: the field names differ from seller to seller.
            'sms_format' => ['default' => 'json', 'rule' => ['in:json,form,query'], 'label' => 'SMS request format'],
            'sms_field_key' => ['default' => 'api_key', 'rule' => ['string', 'alpha_dash', 'max:40'], 'label' => 'Field name for the API key'],
            'sms_field_sender' => ['default' => 'senderid', 'rule' => ['string', 'alpha_dash', 'max:40'], 'label' => 'Field name for the sender ID'],
            'sms_field_to' => ['default' => 'number', 'rule' => ['string', 'alpha_dash', 'max:40'], 'label' => 'Field name for the phone number'],
            'sms_field_message' => ['default' => 'message', 'rule' => ['string', 'alpha_dash', 'max:40'], 'label' => 'Field name for the message'],
            'sms_success_text' => ['default' => '', 'rule' => ['nullable', 'string', 'max:80'], 'label' => 'Text the reply must contain'],
            // Caps on one-time codes; empty keeps the server's own limit.
            'sms_per_phone_per_day' => ['default' => '', 'rule' => ['nullable', 'integer', 'min:1', 'max:100'], 'label' => 'Codes per phone per day'],
            'sms_per_restaurant_per_day' => ['default' => '', 'rule' => ['nullable', 'integer', 'min:1', 'max:100000'], 'label' => 'Codes per restaurant per day'],
            'email_provider' => ['default' => 'mock', 'rule' => ['in:mock,server,smtp'], 'label' => 'Email provider'],
            // Where this installation is deployed. Notes for the people running it; the server itself is configured in its .env.
            'app_domain' => ['default' => '', 'rule' => ['nullable', 'string', 'max:190'], 'label' => 'Guest app domain'],
            'dashboard_domain' => ['default' => '', 'rule' => ['nullable', 'string', 'max:190'], 'label' => 'Restaurant dashboard domain'],
            'platform_domain' => ['default' => '', 'rule' => ['nullable', 'string', 'max:190'], 'label' => 'Platform app domain'],
            'server_address' => ['default' => '', 'rule' => ['nullable', 'string', 'max:190'], 'label' => 'Server address'],
            'ssl_email' => ['default' => '', 'rule' => ['nullable', 'email', 'max:190'], 'label' => 'Email for SSL certificates'],
            // Public website. Contact details show only once filled in; the inquiry email gets a copy of each form.
            'site_email' => ['default' => '', 'rule' => ['nullable', 'email', 'max:190'], 'label' => 'Public contact email'],
            'site_phone' => ['default' => '', 'rule' => ['nullable', 'string', 'max:40'], 'label' => 'Public phone number'],
            'site_address' => ['default' => '', 'rule' => ['nullable', 'string', 'max:190'], 'label' => 'Public office address'],
            'site_hours' => ['default' => '', 'rule' => ['nullable', 'string', 'max:120'], 'label' => 'Office hours'],
            'inquiry_email' => ['default' => '', 'rule' => ['nullable', 'email', 'max:190'], 'label' => 'Send a copy of website messages to'],
            'unit_cost_sms_minor' => ['default' => '', 'rule' => ['nullable', 'integer', 'min:0', 'max:100000000'], 'label' => 'Cost of one SMS'],
            'unit_cost_ai_1k_tokens_minor' => ['default' => '', 'rule' => ['nullable', 'integer', 'min:0', 'max:100000000'], 'label' => 'Cost of 1,000 AI tokens'],
        ];
    }

    public static function get(string $key): string
    {
        $stored = DB::table('platform_settings')->where('key', $key)->value('value');

        return $stored === null ? (self::definitions()[$key]['default'] ?? '') : (string) $stored;
    }

    /** @return array<string, string> */
    public static function all(): array
    {
        $stored = DB::table('platform_settings')->pluck('value', 'key');
        $out = [];
        foreach (self::definitions() as $key => $def) {
            $out[$key] = $stored[$key] ?? $def['default'];
        }

        return $out;
    }

    public static function set(string $key, ?string $value, ?string $by): void
    {
        DB::table('platform_settings')->updateOrInsert(['key' => $key], ['value' => $value, 'updated_by' => $by, 'updated_at' => now(), 'created_at' => now()]);
    }
}
