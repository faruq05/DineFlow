<?php

namespace Database\Seeders;

use App\Models\User;
use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Demo restaurant (fictional). Idempotent: safe to run twice.
 * Staff passwords are random and printed once; they are not stored in the repo.
 */
class UrbanPlateSeeder extends Seeder
{
    private const MENU = [
        ['Starters', [
            ['Chicken Wings', 'মুরগির উইংস', 22000],
            ['Vegetable Spring Rolls', null, 15000],
        ]],
        ['Mains', [
            ['Chicken Biryani', 'মুরগির বিরিয়ানি', 28000],
            ['Beef Burger', null, 45000],
            ['Margherita Pizza', null, 39000],
            ['Grilled Fish', null, 52000],
        ]],
        ['Drinks', [
            ['Fresh Lime Soda', null, 9500],
            ['Iced Tea', null, 12000],
        ]],
    ];

    public function run(): void
    {
        $tenant = Tenant::firstOrCreate(['slug' => 'the-urban-plate'], [
            'name' => 'The Urban Plate',
            'currency' => 'BDT',
            'timezone' => 'Asia/Dhaka',
            'locale' => 'en',
        ]);

        app(TenantContext::class)->runAs($tenant, function () use ($tenant) {
            $this->seedStaff($tenant);
            $this->seedMenu();
            $this->seedTables();
        });
    }

    private function seedStaff(Tenant $tenant): void
    {
        foreach (['owner' => 'Owner', 'waiter' => 'Waiter', 'kitchen' => 'Kitchen'] as $role => $name) {
            $email = "{$role}@urbanplate.test";
            if (User::where('email', $email)->exists()) {
                continue;
            }
            $password = Str::password(16);
            $user = new User(['name' => $name, 'email' => $email, 'password' => Hash::make($password)]);
            $user->tenant_id = $tenant->id;
            $user->role = $role;
            $user->save();

            $this->command?->warn("Created {$email} with password: {$password} (shown once)");
        }
    }

    private function seedMenu(): void
    {
        if (MenuCategory::exists()) {
            return;
        }
        foreach (self::MENU as $i => [$category, $items]) {
            $cat = MenuCategory::create(['name_en' => $category, 'sort_order' => $i + 1]);
            foreach ($items as $j => [$en, $bn, $price]) {
                MenuItem::create([
                    'menu_category_id' => $cat->id,
                    'name_en' => $en,
                    'name_bn' => $bn,
                    'price_minor' => $price, // BDT poisha
                    'sort_order' => $j + 1,
                ]);
            }
        }
    }

    private function seedTables(): void
    {
        for ($n = 1; $n <= 6; $n++) {
            DiningTable::firstOrCreate(['name' => "T{$n}"], ['capacity' => 4]);
        }
    }
}
