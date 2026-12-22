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

/**
 * Development and test demo data: 15 fictional restaurants, each with its own staff, menu and tables.
 * Every demo record lives under a tenant whose slug starts with `demo-`, and the staff emails end in `@demo.dineflow.test`.
 * Never touches Urban Plate or any other restaurant. Idempotent: running it again adds nothing new.
 * Refuses to run in production.
 */
class DemoSeeder extends Seeder
{
    /** Demo logins share one password. Development data only. */
    public const PASSWORD = 'DemoPass-2026!';

    /** slug => [name, area, city-ish branch] */
    public const RESTAURANTS = [
        'demo-star-kabab' => ['Star Kabab House', 'Dhanmondi', 'Dhanmondi 27'],
        'demo-sultan-biryani' => ['Sultan Biryani Ghar', 'Mirpur', 'Mirpur 10'],
        'demo-nawab-bhoj' => ['Nawab Bhoj', 'Old Dhaka', 'Chawkbazar'],
        'demo-bengal-spice' => ['Bengal Spice Kitchen', 'Uttara', 'Uttara Sector 7'],
        'demo-sea-catch' => ['Sea Catch Chattogram', 'Agrabad', 'Agrabad C/A'],
        'demo-pizza-lane' => ['Pizza Lane', 'Banani', 'Banani 11'],
        'demo-chai-adda' => ['Chai Adda', 'Gulshan', 'Gulshan Avenue'],
        'demo-jhal-muri-point' => ['Jhal Muri Point', 'Bashundhara', 'Block D'],
        'demo-rooftop-grill' => ['Rooftop Grill', 'Kalabagan', 'Kalabagan 2'],
        'demo-desi-dhaba' => ['Desi Dhaba', 'Mohammadpur', 'Mohammadpur Town Hall'],
        'demo-sylhet-tea-house' => ['Sylhet Tea House', 'Khulna Road', 'Khulna Sadar'],
        'demo-garden-thali' => ['Garden Thali', 'Baridhara', 'Baridhara DOHS'],
        'demo-noodle-house' => ['Noodle House Dhaka', 'Motijheel', 'Motijheel C/A'],
        'demo-kacchi-corner' => ['Kacchi Corner', 'Narayanganj', 'Narayanganj Station Road'],
        'demo-cafe-bengal' => ['Cafe Bengal', 'Rajshahi', 'Shaheb Bazar'],
    ];

    /** Dish sets by cuisine: [English, Bangla, price in poisha, emoji, category]. */
    private const MENUS = [
        'grill' => [['Chicken Seekh Kabab', 'মুরগির শিক কাবাব', 24000, '🍢', 'Kabab'], ['Beef Bhuna', 'গরুর ভুনা', 38000, '🍛', 'Curry'], ['Naan', 'নান', 6000, '🫓', 'Bread'], ['Borhani', 'বোরহানি', 12000, '🥤', 'Drinks']],
        'biryani' => [['Chicken Biryani', 'চিকেন বিরিয়ানি', 28000, '🍛', 'Rice'], ['Mutton Kacchi', 'মাটন কাচ্চি', 42000, '🍛', 'Rice'], ['Firni', 'ফিরনি', 14000, '🍮', 'Dessert']],
        'bhoj' => [['Shorshe Ilish', 'সরষে ইলিশ', 55000, '🐟', 'Fish'], ['Dal', 'ডাল', 9000, '🥣', 'Sides'], ['Rice', 'ভাত', 5000, '🍚', 'Sides']],
        'spice' => [['Prawn Malai Curry', 'চিংড়ি মালাই', 62000, '🍤', 'Curry'], ['Paratha', 'পরোটা', 7000, '🫓', 'Bread'], ['Mishti Doi', 'মিষ্টি দই', 10000, '🍮', 'Dessert']],
        'sea' => [['Grilled Pomfret', 'গ্রিলড পমফ্রেট', 72000, '🐟', 'Seafood'], ['Crab Fry', 'কাঁকড়া ভাজা', 85000, '🦀', 'Seafood'], ['Lime Soda', 'লাইম সোডা', 9000, '🍋', 'Drinks']],
        'pizza' => [['Margherita', 'মার্গারিটা', 39000, '🍕', 'Pizza'], ['BBQ Chicken Pizza', 'বিবিকিউ চিকেন পিৎজা', 52000, '🍕', 'Pizza'], ['Brownie', 'ব্রাউনি', 22000, '🍫', 'Dessert']],
        'tea' => [['Milk Tea', 'দুধ চা', 8000, '🍵', 'Tea'], ['Samosa', 'সমুচা', 6000, '🥟', 'Snacks'], ['Egg Toast', 'ডিম টোস্ট', 12000, '🍳', 'Snacks']],
        'snack' => [['Jhal Muri', 'ঝালমুড়ি', 6000, '🥡', 'Snacks'], ['Fuchka', 'ফুচকা', 8000, '🥟', 'Snacks'], ['Chotpoti', 'চটপটি', 7000, '🥣', 'Snacks']],
    ];

    /** slug => menu key */
    private const CUISINE = [
        'demo-star-kabab' => 'grill', 'demo-sultan-biryani' => 'biryani', 'demo-nawab-bhoj' => 'bhoj', 'demo-bengal-spice' => 'spice',
        'demo-sea-catch' => 'sea', 'demo-pizza-lane' => 'pizza', 'demo-chai-adda' => 'tea', 'demo-jhal-muri-point' => 'snack',
        'demo-rooftop-grill' => 'grill', 'demo-desi-dhaba' => 'bhoj', 'demo-sylhet-tea-house' => 'tea', 'demo-garden-thali' => 'bhoj',
        'demo-noodle-house' => 'pizza', 'demo-kacchi-corner' => 'biryani', 'demo-cafe-bengal' => 'snack',
    ];

    /** Staff per restaurant: [role, name]. Emails are `<role><n>@<slug>.demo.dineflow.test`. */
    private const STAFF = [['owner', 'Owner'], ['waiter', 'Waiter One'], ['waiter', 'Waiter Two'], ['kitchen', 'Kitchen One']];

    public function run(): void
    {
        if (app()->isProduction() || config('app.env') === 'production') {
            throw new \RuntimeException('DemoSeeder refuses to run in production.');
        }

        foreach (self::RESTAURANTS as $slug => [$name, $area, $branch]) {
            $tenant = Tenant::firstOrCreate(['slug' => $slug], ['name' => $name, 'currency' => 'BDT', 'timezone' => 'Asia/Dhaka', 'locale' => 'en']);
            $tenant->settings = ($tenant->settings ?? []) + ['branch' => $branch, 'address' => "{$area}, Dhaka", 'hours' => '11:00 AM – 11:00 PM', 'demo' => true];
            if ($tenant->charges() === []) {
                $tenant->settings += ['charges' => [['name' => 'Service charge', 'rate_bps' => 500, 'on' => 'food'], ['name' => 'VAT', 'rate_bps' => 500, 'on' => 'running']]];
            }
            $tenant->save();

            app(TenantContext::class)->runAs($tenant, function () use ($tenant, $slug) {
                $this->seedStaff($tenant, $slug);
                $this->seedMenu($slug);
                $this->seedTables();
            });
        }
    }

    private function seedStaff(Tenant $tenant, string $slug): void
    {
        foreach (self::STAFF as $i => [$role, $name]) {
            $email = $role.($role === 'owner' ? '' : $i).'@'.$slug.'.demo.dineflow.test';
            if (User::where('email', $email)->exists()) {
                continue;
            }
            $user = new User(['name' => $name, 'email' => $email, 'password' => Hash::make(self::PASSWORD)]);
            $user->tenant_id = $tenant->id;
            $user->role = $role;
            $user->save();
        }
    }

    private function seedMenu(string $slug): void
    {
        $order = 0;
        foreach (self::MENUS[self::CUISINE[$slug]] as [$en, $bn, $price, $emoji, $category]) {
            $cat = MenuCategory::firstOrCreate(['name_en' => $category], ['sort_order' => ++$order]);
            MenuItem::firstOrCreate(['name_en' => $en], [
                'menu_category_id' => $cat->id, 'name_bn' => $bn, 'price_minor' => $price, 'emoji' => $emoji,
                'sort_order' => $order, 'description_en' => 'Demo dish: '.$en.'.',
            ]);
        }
    }

    private function seedTables(): void
    {
        foreach ([1 => 4, 2 => 4, 3 => 6, 4 => 2] as $n => $seats) {
            DiningTable::firstOrCreate(['name' => "T{$n}"], ['capacity' => $seats, 'area' => 'Main hall']);
        }
    }
}
