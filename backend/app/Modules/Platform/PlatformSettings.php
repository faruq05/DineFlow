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
