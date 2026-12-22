<?php

namespace Database\Seeders;

use App\Models\User;
use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\Operations\Models\StockItem;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Storage\FileStorageProvider;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Seeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Demo restaurant (fictional). Idempotent: safe to run twice, and owner edits are kept.
 * Staff passwords are random and printed once; they are not stored in the repo.
 */
class UrbanPlateSeeder extends Seeder
{
    // name, name_bn, price (poisha), photo, emoji, tags, description, calories, minutes to prepare
    private const CATEGORY_BN = [
        'Starters' => 'শুরুর পদ', 'Biryani & Rice' => 'বিরিয়ানি ও ভাত', 'Curries & Grill' => 'কারি ও গ্রিল',
        'Burgers & Pizza' => 'বার্গার ও পিজ্জা', 'Desserts' => 'মিষ্টি', 'Drinks' => 'পানীয়',
    ];

    private const MENU = [
        'Starters' => [
            ['Chicken Wings', 'মুরগির উইংস', 22000, 'chicken-wings', '🍗', ['halal', 'spicy'], 'Six wings tossed in house chilli glaze.', 480, 15],
            ['BBQ Wings', 'বারবিকিউ উইংস', 26000, 'bbq-wings', '🍗', ['halal'], 'Smoky glaze, celery and a cool dip.', 520, 15],
            ['Vegetable Spring Rolls', 'সবজি স্প্রিং রোল', 15000, 'spring-rolls', '🥟', ['vegetarian'], 'Crisp rolls with sweet chilli dip.', 260, 10],
            ['Beef Samosa', 'বিফ সমুচা', 12000, 'beef-samosa', '🥟', ['halal', 'spicy'], 'Three flaky samosas with tamarind chutney.', 320, 10],
            ['Thai Corn Soup', 'থাই কর্ন স্যুপ', 18000, 'corn-soup', '🍲', ['vegetarian', 'gluten-free'], 'Sweet corn, spring onion, a touch of pepper.', 190, 8],
        ],
        'Biryani & Rice' => [
            ['Chicken Biryani', 'মুরগির বিরিয়ানি', 28000, 'chicken-biryani', '🍛', ['halal'], 'Fragrant rice, tender chicken, raita.', 720, 20],
            ['Kacchi Biryani', 'কাচ্চি বিরিয়ানি', 42000, 'kacchi-biryani', '🍛', ['halal', 'spicy'], 'Slow dum mutton, potato and saffron rice.', 890, 25],
            ['Vegetable Pulao', 'সবজি পোলাও', 22000, 'vegetable-pulao', '🍚', ['vegetarian'], 'Seasonal vegetables in ghee rice.', 540, 18],
            ['Egg Fried Rice', 'ডিম ফ্রাইড রাইস', 24000, 'egg-fried-rice', '🍚', ['halal'], 'Wok tossed with egg, peas and carrot.', 610, 14],
            ['Prawn Fried Rice', 'চিংড়ি ফ্রাইড রাইস', 32000, 'prawn-fried-rice', '🍤', ['halal'], 'Bay prawns, spring onion, light soy.', 650, 16],
            ['Chicken Chow Mein', 'চিকেন চাওমিন', 26000, 'chow-mein', '🍜', ['halal'], 'Egg noodles, chicken and crisp vegetables.', 580, 14],
        ],
        'Curries & Grill' => [
            ['Butter Chicken', 'বাটার চিকেন', 38000, 'butter-chicken', '🍲', ['halal'], 'Charred chicken in a silky tomato butter gravy.', 640, 20],
            ['Chicken Tikka Masala', 'চিকেন টিক্কা মাসালা', 36000, 'chicken-tikka-masala', '🍲', ['halal', 'spicy'], 'Tandoor tikka finished in onion masala.', 610, 20],
            ['Chicken Korma', 'চিকেন কোরমা', 34000, 'chicken-korma', '🍲', ['halal'], 'Mild, rich and cardamom scented.', 590, 18],
            ['Grilled Fish', 'গ্রিলড ফিশ', 52000, 'grilled-fish', '🐟', ['halal', 'gluten-free'], 'Catch of the day with lemon butter and greens.', 430, 22],
            ['Grilled Salmon', 'গ্রিলড স্যামন', 89000, 'grilled-salmon', '🐟', ['gluten-free'], 'Crisp skin salmon, green beans, lemon.', 520, 22],
            ['Mixed Grill Platter', 'মিক্সড গ্রিল প্ল্যাটার', 95000, 'mixed-grill', '🍖', ['halal'], 'Kebabs, tikka and grilled vegetables for two.', 1250, 28],
            ['Butter Naan', 'বাটার নান', 6000, 'butter-naan', '🫓', ['vegetarian'], 'Soft tandoor bread brushed with butter.', 260, 6],
            ['Garlic Naan', 'গার্লিক নান', 8000, 'garlic-naan', '🫓', ['vegetarian'], 'Tandoor bread with garlic and coriander.', 280, 6],
        ],
        'Burgers & Pizza' => [
            ['Beef Burger', 'বিফ বার্গার', 45000, 'beef-burger', '🍔', ['halal'], 'Grilled patty, cheddar, house pickles.', 690, 18],
            ['Double Cheese Burger', 'ডাবল চিজ বার্গার', 52000, 'double-cheese-burger', '🍔', ['halal'], 'Two patties, double cheddar, burger sauce.', 920, 18],
            ['Chicken Burger', 'চিকেন বার্গার', 32000, 'chicken-burger', '🍔', ['halal'], 'Crispy chicken, lettuce, garlic mayo.', 610, 15],
            ['Margherita Pizza', 'মার্গারিটা পিৎজা', 39000, 'margherita-pizza', '🍕', ['vegetarian'], 'Tomato, mozzarella, basil.', 640, 16],
            ['BBQ Chicken Pizza', 'বারবিকিউ চিকেন পিৎজা', 52000, 'bbq-chicken-pizza', '🍕', ['halal'], 'Smoked chicken, onion, mozzarella.', 780, 18],
        ],
        'Desserts' => [
            ['Chocolate Brownie', 'চকলেট ব্রাউনি', 22000, 'chocolate-brownie', '🍫', ['vegetarian'], 'Warm brownie with ice cream.', 520, 8],
            ['Caramel Pudding', 'ক্যারামেল পুডিং', 16000, 'caramel-pudding', '🍮', ['vegetarian', 'gluten-free'], 'Silky custard with dark caramel.', 310, 4],
            ['Creme Brulee', 'ক্রেম ব্রুলে', 24000, 'creme-brulee', '🍮', ['vegetarian', 'gluten-free'], 'Vanilla custard under a burnt sugar crust.', 360, 5],
        ],
        'Drinks' => [
            ['Fresh Lime Soda', 'ফ্রেশ লাইম সোডা', 9500, 'lime-soda', '🍋', ['vegetarian', 'gluten-free'], 'Sweet, salty or mixed.', 90, 4],
            ['Iced Tea', 'আইস টি', 12000, 'iced-tea', '🧋', ['vegetarian', 'gluten-free'], 'Slow brewed, over ice.', 110, 4],
            ['Mango Lassi', 'ম্যাঙ্গো লাচ্ছি', 18000, 'mango-lassi', '🥭', ['vegetarian', 'gluten-free'], 'Ripe mango and thick yoghurt.', 240, 5],
            ['Mint Lemonade', 'মিন্ট লেমনেড', 14000, 'mint-lemonade', '🍃', ['vegetarian', 'gluten-free'], 'Fresh pressed with crushed mint.', 120, 5],
        ],
    ];

    // Demo facts for the AI waiter: ingredients, how hot, and diet. Filled only where the owner has none.
    private const DETAILS = [
        'Chicken Wings' => [['chicken', 'chilli glaze', 'garlic'], 'hot', ['halal']],
        'BBQ Wings' => [['chicken', 'barbecue sauce', 'celery', 'dip'], 'mild', ['halal']],
        'Vegetable Spring Rolls' => [['cabbage', 'carrot', 'spring roll pastry', 'sweet chilli dip'], 'mild', ['vegetarian']],
        'Beef Samosa' => [['beef', 'onion', 'samosa pastry', 'tamarind chutney'], 'medium', ['halal']],
        'Thai Corn Soup' => [['sweet corn', 'spring onion', 'pepper'], 'mild', ['vegetarian', 'gluten-free']],
        'Chicken Biryani' => [['basmati rice', 'chicken', 'yoghurt', 'spices', 'raita'], 'medium', ['halal']],
        'Kacchi Biryani' => [['basmati rice', 'mutton', 'potato', 'saffron', 'spices'], 'medium', ['halal']],
        'Vegetable Pulao' => [['rice', 'seasonal vegetables', 'ghee'], 'mild', ['vegetarian']],
        'Egg Fried Rice' => [['rice', 'egg', 'peas', 'carrot', 'soy sauce'], 'mild', ['halal']],
        'Prawn Fried Rice' => [['rice', 'prawns', 'spring onion', 'soy sauce'], 'mild', ['halal']],
        'Chicken Chow Mein' => [['egg noodles', 'chicken', 'vegetables', 'soy sauce'], 'mild', ['halal']],
        'Butter Chicken' => [['chicken', 'tomato', 'butter', 'cream', 'spices'], 'mild', ['halal']],
        'Chicken Tikka Masala' => [['chicken', 'onion', 'tomato', 'yoghurt', 'spices'], 'medium', ['halal']],
        'Chicken Korma' => [['chicken', 'yoghurt', 'cashew', 'cardamom'], 'mild', ['halal']],
        'Grilled Fish' => [['fish', 'lemon', 'butter', 'greens'], 'none', ['halal', 'gluten-free']],
        'Grilled Salmon' => [['salmon', 'green beans', 'lemon'], 'none', ['gluten-free']],
        'Mixed Grill Platter' => [['chicken', 'beef kebab', 'vegetables', 'spices'], 'medium', ['halal']],
        'Butter Naan' => [['wheat flour', 'butter', 'yeast'], 'none', ['vegetarian']],
        'Garlic Naan' => [['wheat flour', 'garlic', 'coriander', 'butter'], 'none', ['vegetarian']],
        'Beef Burger' => [['beef patty', 'cheddar', 'pickles', 'bun'], 'none', ['halal']],
        'Double Cheese Burger' => [['beef patties', 'cheddar', 'burger sauce', 'bun'], 'none', ['halal']],
        'Chicken Burger' => [['fried chicken', 'lettuce', 'garlic mayonnaise', 'bun'], 'mild', ['halal']],
        'Margherita Pizza' => [['pizza dough', 'tomato', 'mozzarella', 'basil'], 'none', ['vegetarian']],
        'BBQ Chicken Pizza' => [['pizza dough', 'smoked chicken', 'onion', 'mozzarella', 'barbecue sauce'], 'mild', ['halal']],
        'Chocolate Brownie' => [['chocolate', 'flour', 'butter', 'egg', 'ice cream'], 'none', ['vegetarian']],
        'Caramel Pudding' => [['milk', 'egg', 'sugar'], 'none', ['vegetarian', 'gluten-free']],
        'Creme Brulee' => [['cream', 'egg yolk', 'vanilla', 'sugar'], 'none', ['vegetarian', 'gluten-free']],
        'Fresh Lime Soda' => [['lime', 'soda water', 'sugar or salt'], 'none', ['vegetarian', 'gluten-free']],
        'Iced Tea' => [['black tea', 'sugar', 'ice'], 'none', ['vegetarian', 'gluten-free']],
        'Mango Lassi' => [['mango', 'yoghurt', 'sugar'], 'none', ['vegetarian', 'gluten-free']],
        'Mint Lemonade' => [['lemon', 'mint', 'sugar', 'water'], 'none', ['vegetarian', 'gluten-free']],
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

    private const PIZZA_OPTIONS = [
        ['id' => 'size', 'label' => 'Size', 'required' => true, 'choices' => [
            ['id' => 'regular', 'label' => '10 inch', 'price_minor' => 0],
            ['id' => 'large', 'label' => '14 inch', 'price_minor' => 24000],
        ]],
        ['id' => 'extras', 'label' => 'Extras', 'required' => false, 'choices' => [
            ['id' => 'cheese', 'label' => 'Extra cheese', 'price_minor' => 8000],
        ]],
    ];

    private const ALLERGENS = ['Beef Burger' => ['gluten', 'milk', 'eggs'], 'Margherita Pizza' => ['gluten', 'milk'], 'BBQ Chicken Pizza' => ['gluten', 'milk'], 'Grilled Fish' => ['fish', 'milk']];

    private const OPTIONS = ['Beef Burger' => self::BURGER_OPTIONS, 'Margherita Pizza' => self::PIZZA_OPTIONS, 'BBQ Chicken Pizza' => self::PIZZA_OPTIONS];

    // area => [table number => seats]
    private const TABLES = [
        'Main hall' => [1 => 4, 2 => 4, 3 => 4, 4 => 4],
        'Terrace' => [5 => 4, 6 => 4],
        'Rooftop' => [7 => 2, 8 => 2, 9 => 4],
        'Family room' => [10 => 6, 11 => 6, 12 => 8],
    ];

    // email prefix => [role, name]
    private const STAFF = [
        'owner' => ['owner', 'Farhana Rahman'],
        'waiter' => ['waiter', 'Sabbir Hossain'],
        'waiter2' => ['waiter', 'Nusrat Jahan'],
        'waiter3' => ['waiter', 'Tanvir Ahmed'],
        'kitchen' => ['kitchen', 'Kamal Uddin'],
        'kitchen2' => ['kitchen', 'Rafiq Islam'],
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

        // `+` keeps whatever the owner has already set.
        $tenant->settings = ($tenant->settings ?? []) + [
            'branch' => 'Gulshan', 'address' => 'Road 11, Gulshan 2, Dhaka', 'hours' => '11:00 AM – 11:00 PM',
            'tagline' => 'Cooked to order, served at your table.',
        ];
        // Demo rates, only for a restaurant that has none yet.
        if ($tenant->charges() === []) {
            $tenant->settings = $tenant->settings + ['charges' => [
                ['name' => 'Service charge', 'rate_bps' => 500, 'on' => 'food'],
                ['name' => 'VAT', 'rate_bps' => 500, 'on' => 'running'],
            ]];
        }
        $tenant->save();

        app(TenantContext::class)->runAs($tenant, function () use ($tenant) {
            $this->seedStaff($tenant);
            $this->seedMenu($tenant);
            $this->seedTables();
            $this->seedStock();
        });

        // Past and live orders, so a demo restaurant does not look empty. Never in production.
        if (! app()->isProduction()) {
            $this->call(DemoActivitySeeder::class, parameters: ['tenant' => $tenant]);
        }
    }

    private function seedStaff(Tenant $tenant): void
    {
        foreach (self::STAFF as $prefix => [$role, $name]) {
            $email = "{$prefix}@urbanplate.test";
            if ($existing = User::where('email', $email)->first()) {
                // Replace only the placeholder names an earlier seed used.
                if ($existing->name === ucfirst($prefix)) {
                    $existing->update(['name' => $name]);
                }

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

    private function seedMenu(Tenant $tenant): void
    {
        // The first seed had one "Mains" category; reuse it instead of leaving it empty.
        if (! MenuCategory::where('name_en', 'Biryani & Rice')->exists()) {
            MenuCategory::where('name_en', 'Mains')->update(['name_en' => 'Biryani & Rice']);
        }

        $order = 0;
        foreach (self::MENU as $category => $items) {
            $cat = MenuCategory::firstOrCreate(['name_en' => $category], ['sort_order' => ++$order]);
            $cat->name_bn ??= self::CATEGORY_BN[$category] ?? null;
            $cat->sort_order = $order;
            $cat->save();
            foreach ($items as $j => [$en, $bn, $price, $photo, $emoji, $tags, $description, $calories, $minutes]) {
                $item = MenuItem::firstOrCreate(['name_en' => $en], [
                    'menu_category_id' => $cat->id,
                    'price_minor' => $price,
                    'sort_order' => $j + 1,
                ]);
                // A dish seeded earlier under "Mains" moves to its new category; other moves are the owner's.
                if (in_array($en, ['Beef Burger', 'Margherita Pizza', 'Grilled Fish'], true)
                    && $item->menu_category_id === MenuCategory::where('name_en', 'Biryani & Rice')->value('id')) {
                    $item->menu_category_id = $cat->id;
                }
                // Display fields are filled only when empty, so the owner's edits survive.
                $item->name_bn ??= $bn;
                $item->emoji ??= $emoji;
                $item->tags ??= $tags;
                $item->description_en ??= $description;
                $item->options ??= self::OPTIONS[$en] ?? null;
                $item->allergens ??= self::ALLERGENS[$en] ?? null;
                $item->calories ??= $calories;
                $item->prep_minutes ??= $minutes;
                [$ingredients, $spice, $dietary] = self::DETAILS[$en];
                $item->ingredients ??= $ingredients;
                $item->spice_level ??= $spice;
                $item->dietary ??= $dietary;
                $item->image_path ??= $this->storePhoto($tenant, $photo);
                $item->save();
            }
        }
    }

    private function storePhoto(Tenant $tenant, string $name): ?string
    {
        $file = database_path("seeders/photos/{$name}.webp");

        return is_file($file)
            ? app(FileStorageProvider::class)->put('menu/'.$tenant->public_id, new UploadedFile($file, "{$name}.webp", 'image/webp', null, true))
            : null;
    }

    private function seedTables(): void
    {
        foreach (self::TABLES as $area => $tables) {
            foreach ($tables as $n => $seats) {
                $table = DiningTable::firstOrCreate(['name' => "T{$n}"], ['capacity' => $seats]);
                $table->area ??= $area;
                $table->save();
            }
        }
    }

    private function seedStock(): void
    {
        foreach (self::STOCK as [$name, $unit, $quantity, $par]) {
            StockItem::firstOrCreate(['name' => $name], ['unit' => $unit, 'quantity' => $quantity, 'par_level' => $par]);
        }
    }
}
