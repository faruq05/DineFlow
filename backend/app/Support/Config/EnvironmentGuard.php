<?php

namespace App\Support\Config;

use RuntimeException;

/** Refuses to boot in production with settings that are unsafe or missing. */
final class EnvironmentGuard
{
    /** @param array{key: ?string, debug: bool, db_password: ?string, customer_url: ?string, dashboard_url: ?string} $settings */
    public static function assertProductionReady(string $environment, array $settings): void
    {
        if ($environment !== 'production') {
            return;
        }

        $public = fn (?string $url) => str_starts_with((string) $url, 'https://') && ! str_contains((string) $url, 'localhost');
        $problems = array_keys(array_filter([
            'APP_KEY is empty' => ! $settings['key'],
            'APP_DEBUG must be false' => $settings['debug'],
            'DB_PASSWORD is empty' => ! $settings['db_password'],
            // Printed QR codes point here, so it has to be a public https address.
            'CUSTOMER_APP_URL must be a public https address' => ! $public($settings['customer_url']),
            // Password reset emails link here.
            'DASHBOARD_URL must be a public https address' => ! $public($settings['dashboard_url']),
        ]));

        if ($problems !== []) {
            throw new RuntimeException('Not ready for production: '.implode('; ', $problems).'.');
        }
    }
}
