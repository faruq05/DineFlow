<?php

use App\Models\User;
use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\Ordering\Models\Order;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Config\ProviderGuard;
use Database\Seeders\UrbanPlateSeeder;
use Illuminate\Support\Facades\Storage;

it('seeds The Urban Plate idempotently with a full menu, tables, staff and demo orders', function () {
    Storage::fake('public');
    $this->seed(UrbanPlateSeeder::class);
    $orders = Order::withoutGlobalScopes()->count();
    $files = count(Storage::disk('public')->allFiles());
    $this->seed(UrbanPlateSeeder::class);

    $tenant = Tenant::where('slug', 'the-urban-plate')->firstOrFail();
    expect($tenant->currency)->toBe('BDT')->and($tenant->timezone)->toBe('Asia/Dhaka');
    expect(Tenant::count())->toBe(1);
    expect(User::where('tenant_id', $tenant->id)->count())->toBe(6);
    expect(MenuCategory::withoutGlobalScopes()->count())->toBe(6);
    expect(MenuItem::withoutGlobalScopes()->count())->toBe(31);
    expect(MenuItem::withoutGlobalScopes()->whereNull('image_path')->count())->toBe(0);
    expect(MenuItem::withoutGlobalScopes()->whereNull('ingredients')->orWhereNull('spice_level')->orWhereNull('dietary')->count())->toBe(0);
    expect($files)->toBe(31)->and(count(Storage::disk('public')->allFiles()))->toBe(31);
    expect(DiningTable::withoutGlobalScopes()->count())->toBe(12);
    expect($orders)->toBeGreaterThan(100)->and(Order::withoutGlobalScopes()->count())->toBe($orders);
});

it('refuses mock providers in production and allows them elsewhere', function () {
    expect(fn () => ProviderGuard::assertNoMockInProduction('production', ['sms' => 'mock']))
        ->toThrow(RuntimeException::class, 'sms');
    ProviderGuard::assertNoMockInProduction('local', ['sms' => 'mock', 'payment' => 'mock']);
    ProviderGuard::assertNoMockInProduction('production', ['sms' => 'real']);
    expect(true)->toBeTrue();
});
