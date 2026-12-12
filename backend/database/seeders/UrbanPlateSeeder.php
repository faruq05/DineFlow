<?php

namespace Database\Seeders;

use App\Models\User;
use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\Operations\Models\StockItem;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Demo restaurant (fictional). Idempotent: safe to run twice, and owner edits are kept.
 * Staff passwords are random and printed once; they are not stored in the repo.
 */
class UrbanPlateSeeder extends Seeder
{
    // name, name_bn, price (poisha), emoji, tags, description
    private const MENU = [
        ['Starters', [
            ['Chicken Wings', 'মুরগির উইংস', 22000, '🍗', ['halal', 'spicy'], 'Six wings tossed in house chilli glaze.'],
            ['Vegetable Spring Rolls', null, 15000, '🥟', ['vegetarian'], 'Crisp rolls with sweet chilli dip.'],
        ]],
        ['Mains', [
            ['Chicken Biryani', 'মুরগির বিরিয়ানি', 28000, '🍛', ['halal'], 'Fragrant rice, tender chicken, raita.'],
            ['Beef Burger', null, 45000, '🍔', ['halal'], 'Grilled patty, cheddar, house pickles.'],
            ['Margherita Pizza', null, 39000, '🍕', ['vegetarian'], 'Tomato, mozzarella, basil.'],
            ['Grilled Fish', null, 52000, '🐟', ['halal'], 'Catch of the day with lemon butter.'],
        ]],
        ['Drinks', [
            ['Fresh Lime Soda', null, 9500, '🍋', ['vegetarian'], 'Sweet, salty or mixed.'],
            ['Iced Tea', null, 12000, '🧋', ['vegetarian'], 'Slow brewed, over ice.'],
        ]],
    ];

    private const BURGER_OPTIONS = [
        ['id' => 'patty', 'label' => 'Patty', 'required' => true, 'choices' => [
            ['id' => 'single', 'label' => 'Single', 'price_minor' => 0],
            ['id' => 'double', 'label' => 'Double', 'price_minor' => 18000],
        ]],
        ['id' => 'extras', 'label' => 'Extras', 'required' => false, 'choices' => [
            ['id' => 'egg', 'label' => 'Fried egg', 'price_minor' => 5000],
        ]],
    ];

    // name => [calories, minutes to prepare]
    private const FACTS = [
        'Chicken Wings' => [480, 15], 'Vegetable Spring Rolls' => [260, 10], 'Chicken Biryani' => [720, 20],
        'Beef Burger' => [690, 18], 'Margherita Pizza' => [640, 16], 'Grilled Fish' => [430, 22],
        'Fresh Lime Soda' => [90, 4], 'Iced Tea' => [110, 4],
    ];

    private const STOCK = [['Basmati rice', 'kg', 18, 10], ['Chicken', 'kg', 6, 12], ['Beef patties', 'pcs', 34, 20], ['Mozzarella', 'kg', 2.5, 4]];

    public function run(): void
    {
        $tenant = Tenant::firstOrCreate(['slug' => 'the-urban-plate'], [
            'name' => 'The Urban Plate',
            'currency' => 'BDT',
            'timezone' => 'Asia/Dhaka',
            'locale' => 'en',
        ]);

        // Demo rates; `+` keeps whatever the owner has already set.
        $tenant->settings = ($tenant->settings ?? []) + [
            'service_charge_bps' => 500, 'tax_bps' => 500,
            'branch' => 'Gulshan', 'address' => 'Road 11, Gulshan 2, Dhaka', 'hours' => '11:00 AM – 11:00 PM',
            'tagline' => 'Cooked to order, served at your table.',
        ];
        $tenant->save();

        app(TenantContext::class)->runAs($tenant, function () use ($tenant) {
            $this->seedStaff($tenant);
            $this->seedMenu();
            $this->seedTables();
            $this->seedStock();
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
        foreach (self::MENU as $i => [$category, $items]) {
            $cat = MenuCategory::firstOrCreate(['name_en' => $category], ['sort_order' => $i + 1]);
            foreach ($items as $j => [$en, $bn, $price, $emoji, $tags, $description]) {
                $item = MenuItem::firstOrCreate(['name_en' => $en], [
                    'menu_category_id' => $cat->id,
                    'name_bn' => $bn,
                    'price_minor' => $price,
                    'sort_order' => $j + 1,
                ]);
                // Display fields are filled only when empty, so the owner's edits survive.
                $item->emoji ??= $emoji;
                $item->tags ??= $tags;
                $item->description_en ??= $description;
                if ($en === 'Beef Burger') {
                    $item->options ??= self::BURGER_OPTIONS;
                }
                $item->calories ??= self::FACTS[$en][0] ?? null;
                $item->prep_minutes ??= self::FACTS[$en][1] ?? null;
                $item->save();
            }
        }
    }

    private function seedTables(): void
    {
        for ($n = 1; $n <= 6; $n++) {
            $table = DiningTable::firstOrCreate(['name' => "T{$n}"], ['capacity' => 4]);
            $table->area ??= $n <= 4 ? 'Main hall' : 'Terrace';
            $table->save();
        }
    }

    private function seedStock(): void
    {
        foreach (self::STOCK as [$name, $unit, $quantity, $par]) {
            StockItem::firstOrCreate(['name' => $name], ['unit' => $unit, 'quantity' => $quantity, 'par_level' => $par]);
        }
    }
}
