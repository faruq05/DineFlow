<?php

namespace App\Modules\Billing;

use App\Modules\Billing\Models\PaymentAccount;
use App\Modules\Platform\Vault;
use App\Support\Tenancy\TenantContext;

/** The gateway for the restaurant in context: its own SSLCommerz store when saved and on, else what the server allows. */
class Gateways
{
    public static function current(): PaymentGateway
    {
        $driver = config('dineflow.drivers.payment');
        if ($driver === 'none') {
            return new DisabledPaymentGateway;
        }
        $account = app(TenantContext::class)->get() !== null && Vault::ready() ? PaymentAccount::current() : null;
        if ($account?->is_active) {
            return new SslCommerzPaymentGateway($account);
        }

        return $driver === 'mock' ? new MockPaymentGateway : new DisabledPaymentGateway;
    }
}
