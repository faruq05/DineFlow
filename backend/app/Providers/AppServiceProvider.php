<?php

namespace App\Providers;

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
    }

    public function boot(): void
    {
        \App\Support\Config\ProviderGuard::assertNoMockInProduction(
            $this->app->environment(),
            config('dineflow.drivers'),
        );
    }
}
