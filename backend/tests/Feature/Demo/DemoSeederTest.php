<?php

use App\Models\User;
use App\Modules\Tenancy\Models\Tenant;
use Database\Seeders\DemoSeeder;
use Illuminate\Support\Facades\DB;

it('seeds fifteen isolated demo restaurants and runs twice without duplicates', function () {
    $this->seed(DemoSeeder::class);
    $counts = fn () => [
        'tenants' => Tenant::query()->where('slug', 'like', 'demo-%')->count(),
        'users' => User::query()->where('email', 'like', '%.demo.dineflow.test')->count(),
        'items' => DB::table('menu_items')->count(),
        'categories' => DB::table('menu_categories')->count(),
        'tables' => DB::table('dining_tables')->count(),
    ];
    $first = $counts();
    expect($first)->toMatchArray(['tenants' => 15, 'users' => 60]);

    $this->seed(DemoSeeder::class);
    expect($counts())->toBe($first);
});

it('keeps each demo restaurant menu inside its own tenant', function () {
    $this->seed(DemoSeeder::class);
    $tenant = Tenant::query()->where('slug', 'demo-star-kabab')->firstOrFail();
    $other = Tenant::query()->where('slug', 'demo-pizza-lane')->firstOrFail();
    expect(DB::table('menu_items')->where('tenant_id', $tenant->id)->count())->toBeGreaterThan(0)
        ->and(DB::table('menu_items')->where('tenant_id', $other->id)->count())->toBeGreaterThan(0)
        ->and(DB::table('menu_items')->where('tenant_id', $tenant->id)->where('name_en', 'Margherita')->exists())->toBeFalse();
});

it('refuses to run in production', function () {
    $original = app()->environment();
    app()->instance('env', 'production');
    try {
        expect(fn () => $this->seed(DemoSeeder::class))->toThrow(RuntimeException::class);
    } finally {
        app()->instance('env', $original);
    }
});
