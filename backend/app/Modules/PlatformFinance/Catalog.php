<?php

namespace App\Modules\PlatformFinance;

/** The limits and features a plan can set. A restaurant's real usage is compared with these in the usage phase. */
class Catalog
{
    /** @return array<string, string> key => label */
    public static function limits(): array
    {
        return [
            'staff_accounts' => 'Staff accounts',
            'tables' => 'Tables',
            'menu_items' => 'Menu items',
            'orders_per_month' => 'Orders per month',
            'ai_requests_per_month' => 'AI waiter requests per month',
            'sms_per_month' => 'SMS per month',
        ];
    }

    /** @return array<string, string> key => label */
    public static function features(): array
    {
        return [
            'ai_waiter' => 'AI waiter',
            'coupons' => 'Coupons',
            'follow_up' => 'Follow-up emails',
            'reports' => 'Daily reports',
            'custom_theme' => 'Custom theme',
        ];
    }

    /** @return array<string, int> interval => months */
    public static function intervals(): array
    {
        return ['month' => 1, 'quarter' => 3, 'year' => 12];
    }
}
