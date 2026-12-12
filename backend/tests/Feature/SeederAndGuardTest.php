<?php

use App\Modules\Menu\Models\MenuItem;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Config\ProviderGuard;
use Database\Seeders\UrbanPlateSeeder;

it('seeds The Urban Plate idempotently with 8 items, 6 tables, 3 staff', function () {
    $this->seed(UrbanPlateSeeder::class);
    $this->seed(UrbanPlateSeeder::class);

    $tenant = Tenant::where('slug', 'the-urban-plate')->firstOrFail();
    expect($tenant->currency)->toBe('BDT')->and($tenant->timezone)->toBe('Asia/Dhaka');
    expect(Tenant::count())->toBe(1);
    expect(\App\Models\User::where('tenant_id', $tenant->id)->count())->toBe(3);
    expect(MenuItem::withoutGlobalScopes()->count())->toBe(8);
    expect(DiningTable::withoutGlobalScopes()->count())->toBe(6);
});

it('refuses mock providers in production and allows them elsewhere', function () {
    expect(fn () => ProviderGuard::assertNoMockInProduction('production', ['sms' => 'mock']))
        ->toThrow(RuntimeException::class, 'sms');
    ProviderGuard::assertNoMockInProduction('local', ['sms' => 'mock', 'payment' => 'mock']);
    ProviderGuard::assertNoMockInProduction('production', ['sms' => 'real']);
    expect(true)->toBeTrue();
});
