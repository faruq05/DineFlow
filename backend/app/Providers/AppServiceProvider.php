<?php

namespace App\Providers;

use App\Modules\Billing\Gateways;
use App\Modules\Billing\PaymentGateway;
use App\Modules\Platform\AiManagement;
use App\Modules\Platform\Messaging\LoggedSms;
use App\Modules\Platform\Messaging\Providers;
use App\Modules\Platform\PlatformSettings;
use App\Support\Ai\AiOverrides;
use App\Support\Config\EnvironmentGuard;
use App\Support\Config\ProviderGuard;
use App\Support\Mail\EmailProvider;
use App\Support\Mail\LaravelEmailProvider;
use App\Support\Sms\MockSmsProvider;
use App\Support\Sms\SmsProvider;
use App\Support\Storage\FileStorageProvider;
use App\Support\Storage\LocalFileStorage;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\ServiceProvider;
use RuntimeException;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->scoped(TenantContext::class);
        $this->app->bind(FileStorageProvider::class, LocalFileStorage::class);
        $this->app->bind(EmailProvider::class, LaravelEmailProvider::class);
        $this->app->bind(AiOverrides::class, AiManagement::class);
        // SMS_DRIVER=gateway (required in production) sends through the gateway saved in the platform settings. See docs/SMS.md.
        $this->app->bind(SmsProvider::class, fn () => match (config('dineflow.drivers.sms')) {
            'mock' => PlatformSettings::get('sms_provider') === 'gateway' ? new LoggedSms(Providers::smsGateway()) : new MockSmsProvider,
            'gateway' => new LoggedSms(Providers::smsGateway()),
            default => throw new RuntimeException('No SMS adapter for driver "'.config('dineflow.drivers.sms').'" yet. See docs/SMS.md.'),
        });
        // PAYMENT_DRIVER: mock (development), none (pay at the restaurant only) or sslcommerz (each restaurant's own store).
        $this->app->bind(PaymentGateway::class, fn () => Gateways::current());
    }

    public function boot(): void
    {
        EnvironmentGuard::assertProductionReady($this->app->environment(), [
            'key' => config('app.key'),
            'debug' => (bool) config('app.debug'),
            'db_password' => config('database.connections.'.config('database.default').'.password'),
            'customer_url' => config('dineflow.customer_url'),
            'dashboard_url' => config('dineflow.dashboard_url'),
        ]);
        ProviderGuard::assertNoMockInProduction(
            $this->app->environment(),
            config('dineflow.drivers'),
        );
    }
}
