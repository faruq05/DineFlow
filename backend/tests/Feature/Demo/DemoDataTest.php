<?php

use App\Modules\Tenancy\Models\Tenant;
use Database\Seeders\DemoDataSeeder;
use Database\Seeders\DemoPlatformSeeder;
use Illuminate\Support\Facades\DB;

it('fills every platform and restaurant module with demo data, and running it twice adds nothing', function () {
    $this->seed(DemoDataSeeder::class);

    expect(DB::table('tenants')->where('slug', 'like', 'demo-%')->count())->toBe(15)
        ->and(DB::table('orders')->where('idempotency_key', 'like', 'demo-hist-%')->count())->toBeGreaterThanOrEqual(500)
        ->and(DB::table('platform_subscriptions')->whereIn('tenant_id', DB::table('tenants')->where('slug', 'like', 'demo-%')->pluck('id'))->count())->toBe(15)
        ->and(DB::table('platform_invoices')->where('created_by', 'demo')->count())->toBeGreaterThan(50)
        ->and(DB::table('platform_payments')->where('is_test', true)->exists())->toBeTrue()
        ->and(DB::table('platform_refunds')->exists())->toBeTrue()
        ->and(DB::table('platform_expenses')->where('created_by', 'demo')->count())->toBeGreaterThan(20)
        ->and(DB::table('platform_incomes')->where('created_by', 'demo')->count())->toBe(2)
        ->and(DB::table('platform_shareholders')->where('created_by', 'demo')->count())->toBe(3)
        ->and(DB::table('platform_distributions')->where('created_by', 'demo')->count())->toBe(2)
        ->and(DB::table('platform_commission_entries')->count())->toBeGreaterThan(0)
        ->and(DB::table('support_tickets')->count())->toBe(5)
        ->and(DB::table('platform_messages')->where('created_by', 'demo')->count())->toBe(18)
        ->and(DB::table('subscription_requests')->count())->toBe(3)
        ->and(DB::table('assistant_usage')->count())->toBeGreaterThan(1000)
        ->and(DB::table('platform_roles')->whereIn('name', ['Demo finance', 'Demo support'])->count())->toBe(2);

    $before = [DB::table('orders')->count(), DB::table('platform_invoices')->count(), DB::table('platform_expenses')->count(), DB::table('support_tickets')->count()];
    $this->seed(DemoDataSeeder::class);
    expect([DB::table('orders')->count(), DB::table('platform_invoices')->count(), DB::table('platform_expenses')->count(), DB::table('support_tickets')->count()])->toBe($before);
});

it('lets the demo platform staff sign in and read the books', function () {
    $this->seed(DemoDataSeeder::class);

    $token = $this->postJson('/api/v1/platform/auth/login', ['email' => 'superadmin@platform.demo.dineflow.test', 'password' => DemoPlatformSeeder::PASSWORD])
        ->assertOk()->json('token');
    $headers = ['Authorization' => 'Bearer '.$token];
    $from = now()->subMonths(6)->startOfMonth()->toDateString();
    $to = now()->toDateString();

    $report = $this->getJson("/api/v1/platform/finance/profit-loss?from=$from&to=$to", $headers)->assertOk()->json('data');
    expect($report['totals']['revenue']['total_minor'])->toBeGreaterThan(0);

    $this->postJson('/api/v1/platform/auth/login', ['email' => 'support@platform.demo.dineflow.test', 'password' => DemoPlatformSeeder::PASSWORD])->assertOk();
});

it('removes only the demo data, and seeds again cleanly afterwards', function () {
    $this->seed(DemoDataSeeder::class);
    $real = Tenant::create(['name' => 'Real Cafe', 'slug' => 'real-cafe', 'currency' => 'BDT', 'timezone' => 'Asia/Dhaka', 'locale' => 'en']);

    $this->artisan('dineflow:demo:remove')->assertSuccessful();
    expect(DB::table('tenants')->where('slug', 'like', 'demo-%')->count())->toBe(15);

    $this->artisan('dineflow:demo:remove', ['--force' => true])->assertSuccessful();
    expect(DB::table('tenants')->where('slug', 'like', 'demo-%')->count())->toBe(0)
        ->and(DB::table('tenants')->where('id', $real->id)->exists())->toBeTrue()
        ->and(DB::table('orders')->where('idempotency_key', 'like', 'demo-%')->count())->toBe(0)
        ->and(DB::table('platform_invoices')->count())->toBe(0)
        ->and(DB::table('platform_subscriptions')->count())->toBe(0)
        ->and(DB::table('platform_accounts')->where('name', 'like', 'Demo %')->count())->toBe(0)
        ->and(DB::table('users')->where('email', 'like', '%demo.dineflow.test')->count())->toBe(0)
        ->and(DB::table('platform_plans')->where('code', 'like', 'demo-%')->count())->toBe(0);

    $this->seed(DemoDataSeeder::class);
    expect(DB::table('tenants')->where('slug', 'like', 'demo-%')->count())->toBe(15);
});
