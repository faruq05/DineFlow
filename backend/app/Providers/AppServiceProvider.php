<?php

namespace App\Providers;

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
        $this->app->bind(\App\Modules\Billing\PaymentGateway::class, \App\Modules\Billing\MockPaymentGateway::class);
    }

    public function boot(): void
    {
        \App\Support\Config\ProviderGuard::assertNoMockInProduction(
            $this->app->environment(),
            config('dineflow.drivers'),
        );
    }
}
