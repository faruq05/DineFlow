<?php

namespace App\Modules\PlatformFinance\Payments;

use App\Modules\Platform\PlatformSettings;

/** Picks the gateway the platform setting names. The mock is never offered in production. */
class Gateways
{
    public static function named(string $name): PlatformPaymentGateway
    {
        if ($name === 'mock') {
            if (app()->isProduction()) {
                throw new PaymentUnavailable('Online payment is not available yet.');
            }

            return new MockPlatformGateway;
        }

        return match ($name) {
            'sslcommerz' => new SslcommerzPlatformGateway,
            default => throw new PaymentUnavailable('Online payment is not available yet.'),
        };
    }

    public static function current(): PlatformPaymentGateway
    {
        return self::named(PlatformSettings::get('payment_provider'));
    }
}
