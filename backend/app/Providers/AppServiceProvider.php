<?php

namespace App\Providers;

use App\Modules\Billing\DisabledPaymentGateway;
use App\Modules\Billing\MockPaymentGateway;
use App\Modules\Billing\PaymentGateway;
use App\Support\Config\EnvironmentGuard;
use App\Support\Config\ProviderGuard;
use App\Support\Sms\MockSmsProvider;
use App\Support\Sms\SmsProvider;
use App\Support\Storage\FileStorageProvider;
use App\Support\Storage\LocalFileStorage;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->scoped(TenantContext::class);
        $this->app->bind(FileStorageProvider::class, LocalFileStorage::class);
        // Only the mock exists; a real SMS adapter is NEEDS CREDENTIALS (Stage 4).
        $this->app->bind(SmsProvider::class, MockSmsProvider::class);
        // Only the mock exists; a real gateway (SSLCommerz) is NEEDS CREDENTIALS.
        $this->app->bind(PaymentGateway::class, fn () => config('dineflow.drivers.payment') === 'none' ? new DisabledPaymentGateway : new MockPaymentGateway);
    }

    public function boot(): void
    {
        EnvironmentGuard::assertProductionReady($this->app->environment(), [
            'key' => config('app.key'),
            'debug' => (bool) config('app.debug'),
            'db_password' => config('database.connections.'.config('database.default').'.password'),
            'customer_url' => config('dineflow.customer_url'),
        ]);
        ProviderGuard::assertNoMockInProduction(
            $this->app->environment(),
            config('dineflow.drivers'),
        );
    }
}
