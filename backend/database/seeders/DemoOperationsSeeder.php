<?php

namespace Database\Seeders;

use App\Modules\Ordering\BillCalculator;
use App\Modules\Tenancy\Models\Tenant;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Stage 2 of the demo data: six months of orders, bills and payments for every demo restaurant, expenses and
 * stock, plus live tables with open visits. Dates are relative to the moment the seeder runs.
 * Only touches tenants whose slug starts with `demo-`. Idempotent: a restaurant that already has history is left alone
 * (its live tables are brought up to date). Development data only; refuses to run in production.
 */
class DemoOperationsSeeder extends Seeder
{
    public const DAYS = 180;

    private const GUESTS = ['Arif', 'Mitu', 'Shakil', 'Tasnim', 'Rumana', 'Imran', 'Priya', 'Fahim', 'Sadia', 'Zubair', 'Nabila', 'Rakib'];

    private const FLOW = ['New', 'Accepted', 'Preparing', 'Ready', 'Served', 'Completed'];

    // status of the live order, minutes ago it was placed, service request it raises
    private const LIVE = [['New', 2, null], ['Accepted', 6, null], ['Preparing', 13, 'call_server'], ['Preparing', 19, null], ['Ready', 26, null], ['Served', 48, 'bill']];

    private const METHODS = ['cash', 'cash', 'cash', 'card', 'card', 'online', 'online'];

    public function run(): void
    {
        if (app()->isProduction() || config('app.env') === 'production') {
            throw new \RuntimeException('DemoOperationsSeeder refuses to run in production.');
        }

        foreach (Tenant::query()->where('slug', 'like', 'demo-%')->orderBy('id')->get() as $tenant) {
            $this->seedTenant($tenant);
        }
    }

    private function seedTenant(Tenant $tenant): void
    {
        if (DB::table('orders')->where('tenant_id', $tenant->id)->where('idempotency_key', 'like', 'demo-hist-%')->exists()) {
            $this->refreshLive($tenant);

            return;
        }

        DB::transaction(function () use ($tenant) {
            $charges = $this->setCharges($tenant);
            $menu = DB::table('menu_items')->where('tenant_id', $tenant->id)->where('is_available', true)->orderBy('id')->get()->all();
            $tables = DB::table('dining_tables')->where('tenant_id', $tenant->id)->where('is_active', true)->orderBy('id')->get()->all();
            $waiters = $this->userIds($tenant, 'waiter');
            $cooks = $this->userIds($tenant, 'kitchen');
            $owner = $this->userIds($tenant, 'owner')[0] ?? null;
            if ($menu === [] || $tables === []) {
                return;
            }

            mt_srand(crc32($tenant->slug));
            $tz = $tenant->timezone ?: 'Asia/Dhaka';
            $now = CarbonImmutable::now('UTC');
            $number = max(1000, (int) DB::table('orders')->where('tenant_id', $tenant->id)->max('number'));
            $currency = $tenant->currency;

            for ($back = self::DAYS - 1; $back >= 0; $back--) {
                $day = CarbonImmutable::now($tz)->subDays($back)->startOfDay();
                $count = in_array($day->dayOfWeekIso, [5, 6], true) ? mt_rand(3, 4) : mt_rand(1, 3);
                $times = [];
                for ($i = 0; $i < $count; $i++) {
                    $hour = [12, 13, 13, 14, 19, 20, 20, 21, 21][mt_rand(0, 8)];
                    $at = $day->setTime($hour, mt_rand(0, 59))->utc();
                    if ($at->lessThan($now->subHour())) {
                        $times[] = $at;
                    }
                }
                sort($times);
                foreach ($times as $at) {
                    $number++;
                    $cancelled = mt_rand(1, 100) <= 4;
                    $table = $tables[mt_rand(0, count($tables) - 1)];
                    $waiter = $waiters && mt_rand(0, 2) === 0 ? $waiters[array_rand($waiters)] : null;
                    $cook = $cooks ? $cooks[array_rand($cooks)] : null;
                    $key = 'demo-hist-'.$number;
                    $closed = $at->addMinutes(55);
                    $items = $this->pickItems($menu);
                    $subtotal = array_sum(array_map(fn ($l) => $l['price'] * $l['qty'], $items));
                    $totals = BillCalculator::totals($subtotal, $currency, $charges);

                    $sessionId = DB::table('table_sessions')->insertGetId([
                        'tenant_id' => $tenant->id, 'dining_table_id' => $table->id, 'status' => 'closed', 'public_id' => (string) Str::ulid(),
                        'closed_at' => $this->ts($closed), 'created_at' => $this->ts($at), 'updated_at' => $this->ts($closed),
                    ]);

                    $paymentId = null;
                    $paidBy = null;
                    if (! $cancelled) {
                        $method = self::METHODS[mt_rand(0, count(self::METHODS) - 1)];
                        $paidBy = $method === 'online' ? null : ($waiter ?? $owner);
                        $paymentId = DB::table('payments')->insertGetId([
                            'public_id' => (string) Str::ulid(), 'tenant_id' => $tenant->id, 'table_session_id' => $sessionId,
                            'method' => $method, 'status' => 'Paid', 'amount_minor' => $totals['total'], 'currency' => $currency,
                            'idempotency_key' => $key, 'user_id' => $paidBy, 'paid_at' => $this->ts($closed->subMinutes(5)),
                            'created_at' => $this->ts($closed->subMinutes(5)), 'updated_at' => $this->ts($closed->subMinutes(5)),
                        ]);
                    }

                    $orderId = DB::table('orders')->insertGetId([
                        'public_id' => (string) Str::ulid(), 'tenant_id' => $tenant->id, 'table_session_id' => $sessionId,
                        'dining_table_id' => $table->id, 'table_name' => $table->name, 'number' => $number,
                        'customer_name' => self::GUESTS[mt_rand(0, count(self::GUESTS) - 1)], 'customer_phone' => '0170000'.str_pad((string) mt_rand(0, 9999), 4, '0', STR_PAD_LEFT),
                        'status' => $cancelled ? 'Cancelled' : 'Completed', 'payment_status' => $cancelled ? 'Unpaid' : 'Paid',
                        'currency' => $currency, 'subtotal_minor' => $totals['subtotal'], 'charges' => json_encode($totals['charges']),
                        'total_minor' => $totals['total'], 'service_charge_bps' => 0, 'tax_bps' => 0, 'duty_bps' => 0,
                        'eta_minutes' => max(array_map(fn ($l) => (int) $l['prep'], $items)) ?: null,
                        'cancel_reason' => $cancelled ? 'Guest changed their mind' : null,
                        'placed_by_user_id' => $waiter, 'payment_id' => $paymentId,
                        'idempotency_key' => $key, 'request_hash' => hash('sha256', $key),
                        'created_at' => $this->ts($at), 'updated_at' => $this->ts($closed),
                    ]);

                    $this->insertItems($tenant->id, $orderId, $items, $at);
                    $steps = $cancelled ? ['New', 'Cancelled'] : self::FLOW;
                    $this->insertLogs($tenant->id, $orderId, $steps, $at, $waiter, $cook);
                    DB::table('table_sessions')->where('id', $sessionId)->update(['bill_snapshot' => json_encode($cancelled ? null : [
                        'closed_at' => $closed->toIso8601String(), 'table' => $table->name, 'currency' => $currency,
                        'totals' => $totals, 'payment' => ['method' => DB::table('payments')->where('id', $paymentId)->value('method'), 'amount_minor' => $totals['total']],
                        'lines' => array_map(fn ($l) => ['order' => $number, 'name' => $l['name'], 'qty' => $l['qty'], 'unit_price' => $l['price'], 'choices' => [], 'note' => null], $items),
                    ])]);
                }
            }
            mt_srand();

            $this->seedExpenses($tenant, $owner, $now);
            $this->seedLive($tenant, $menu, $tables, $charges, $number, $cooks, $waiters);
        });
    }

    /** Writes the restaurant's charges (service, supplementary duty, VAT) in calculation order. Demo restaurants only. */
    private function setCharges(Tenant $tenant): array
    {
        $charges = [['name' => 'Service charge', 'rate_bps' => 500, 'on' => 'food']];
        if ($tenant->id % 2 === 0) {
            $charges[] = ['name' => 'Supplementary duty', 'rate_bps' => 1000, 'on' => 'food'];
        }
        $charges[] = ['name' => 'VAT', 'rate_bps' => 500, 'on' => 'running'];

        $settings = $tenant->settings ?? [];
        $settings['charges'] = $charges;
        DB::table('tenants')->where('id', $tenant->id)->update(['settings' => json_encode($settings)]);

        return $charges;
    }

    /** @return list<int> */
    private function userIds(Tenant $tenant, string $role): array
    {
        return DB::table('users')->where('tenant_id', $tenant->id)->where('role', $role)->orderBy('id')->pluck('id')->map(fn ($id) => (int) $id)->all();
    }

    /**
     * @param  list<object>  $menu
     * @return list<array{id: int, name: string, price: int, prep: ?int, qty: int}>
     */
    private function pickItems(array $menu): array
    {
        /** @var array<int, array{id: int, name: string, price: int, prep: ?int, qty: int}> $picked */
        $picked = [];
        $count = mt_rand(2, 4);
        for ($i = 0; $i < $count; $i++) {
            $item = $menu[mt_rand(0, count($menu) - 1)];
            $id = (int) $item->id;
            if (! isset($picked[$id])) {
                $picked[$id] = ['id' => $id, 'name' => (string) $item->name_en, 'price' => (int) $item->price_minor, 'prep' => $item->prep_minutes === null ? null : (int) $item->prep_minutes, 'qty' => 0];
            }
            $picked[$id]['qty'] += mt_rand(1, 10) > 8 ? 2 : 1;
        }

        return array_values($picked);
    }

    /** @param  list<array{id: int, name: string, price: int, prep: ?int, qty: int}>  $items */
    private function insertItems(int $tenantId, int $orderId, array $items, CarbonImmutable $at): void
    {
        $rows = [];
        foreach ($items as $l) {
            $rows[] = ['tenant_id' => $tenantId, 'order_id' => $orderId, 'menu_item_id' => $l['id'], 'name' => $l['name'],
                'unit_price_minor' => $l['price'], 'qty' => $l['qty'], 'choices' => '[]', 'note' => null,
                'created_at' => $this->ts($at), 'updated_at' => $this->ts($at)];
        }
        DB::table('order_items')->insert($rows);
    }

    /** @param  list<string>  $steps */
    private function insertLogs(int $tenantId, int $orderId, array $steps, CarbonImmutable $at, ?int $waiter, ?int $cook): void
    {
        $rows = [];
        $from = null;
        foreach ($steps as $step => $to) {
            $when = $at->addMinutes($step * 4);
            $rows[] = ['tenant_id' => $tenantId, 'order_id' => $orderId, 'from_status' => $from, 'to_status' => $to,
                'user_id' => $from === null ? $waiter : $cook, 'created_at' => $this->ts($when), 'updated_at' => $this->ts($when)];
            $from = $to;
        }
        DB::table('order_status_logs')->insert($rows);
    }

    private function seedExpenses(Tenant $tenant, ?int $owner, CarbonImmutable $now): void
    {
        $rows = [];
        for ($month = 5; $month >= 0; $month--) {
            $first = $now->subMonths($month)->startOfMonth();
            $rows[] = ['tenant_id' => $tenant->id, 'description' => 'Shop rent', 'category' => 'rent', 'amount_minor' => 4500000, 'spent_on' => $first->addDays(0)->toDateString(), 'user_id' => $owner];
            $rows[] = ['tenant_id' => $tenant->id, 'description' => 'Electricity and water', 'category' => 'utilities', 'amount_minor' => mt_rand(380000, 520000), 'spent_on' => $first->addDays(9)->toDateString(), 'user_id' => $owner];
            $rows[] = ['tenant_id' => $tenant->id, 'description' => 'Staff salaries', 'category' => 'salaries', 'amount_minor' => 9000000, 'spent_on' => $first->addDays(27)->toDateString(), 'user_id' => $owner];
            foreach ([4, 11, 18, 25] as $day) {
                $rows[] = ['tenant_id' => $tenant->id, 'description' => 'Market purchase', 'category' => 'ingredients', 'amount_minor' => mt_rand(900000, 1600000), 'spent_on' => $first->addDays($day)->toDateString(), 'user_id' => $owner];
            }
        }
        foreach ($rows as &$row) {
            $row['created_at'] = now();
            $row['updated_at'] = now();
        }
        DB::table('expenses')->insert($rows);

        DB::table('stock_items')->insert(array_map(fn (array $s) => ['tenant_id' => $tenant->id, ...$s, 'created_at' => now(), 'updated_at' => now()], [
            ['name' => 'Basmati rice', 'unit' => 'kg', 'quantity' => 42, 'par_level' => 30],
            ['name' => 'Chicken', 'unit' => 'kg', 'quantity' => 9, 'par_level' => 15],
            ['name' => 'Cooking oil', 'unit' => 'litre', 'quantity' => 14, 'par_level' => 10],
        ]));
    }

    /**
     * @param  list<object>  $menu
     * @param  list<object>  $tables
     * @param  list<array{name: string, rate_bps: int, on: string}>  $charges
     * @param  list<int>  $cooks
     * @param  list<int>  $waiters
     */
    private function seedLive(Tenant $tenant, array $menu, array $tables, array $charges, int $number, array $cooks, array $waiters): void
    {
        $taken = DB::table('table_sessions')->where('tenant_id', $tenant->id)->where('status', 'open')->pluck('dining_table_id')->all();
        $free = array_values(array_filter($tables, fn ($t) => ! in_array($t->id, $taken, true)));
        $now = CarbonImmutable::now('UTC');

        foreach (self::LIVE as $i => [$status, $minutes, $request]) {
            if (! isset($free[$i])) {
                break;
            }
            $table = $free[$i];
            $at = $now->subMinutes($minutes);
            $items = $this->pickItems($menu);
            $subtotal = array_sum(array_map(fn ($l) => $l['price'] * $l['qty'], $items));
            $totals = BillCalculator::totals($subtotal, $tenant->currency, $charges);
            $sessionId = DB::table('table_sessions')->insertGetId(['tenant_id' => $tenant->id, 'dining_table_id' => $table->id, 'status' => 'open',
                'public_id' => (string) Str::ulid(), 'created_at' => $this->ts($at), 'updated_at' => $this->ts($at)]);
            $number++;
            $key = 'demo-live-'.$i;
            $orderId = DB::table('orders')->insertGetId([
                'public_id' => (string) Str::ulid(), 'tenant_id' => $tenant->id, 'table_session_id' => $sessionId, 'dining_table_id' => $table->id,
                'table_name' => $table->name, 'number' => $number, 'customer_name' => self::GUESTS[$i % count(self::GUESTS)], 'customer_phone' => '01800000'.str_pad((string) $i, 3, '0', STR_PAD_LEFT),
                'status' => $status, 'payment_status' => 'Unpaid', 'currency' => $tenant->currency, 'subtotal_minor' => $totals['subtotal'],
                'charges' => json_encode($totals['charges']), 'total_minor' => $totals['total'], 'service_charge_bps' => 0, 'tax_bps' => 0, 'duty_bps' => 0,
                'idempotency_key' => $key, 'request_hash' => hash('sha256', $key), 'created_at' => $this->ts($at), 'updated_at' => $this->ts($at),
            ]);
            $this->insertItems($tenant->id, $orderId, $items, $at);
            $upTo = array_search($status, self::FLOW, true);
            $this->insertLogs($tenant->id, $orderId, array_slice(self::FLOW, 0, $upTo + 1), $at, $waiters[0] ?? null, $cooks[0] ?? null);
            if ($request) {
                DB::table('service_requests')->insert(['tenant_id' => $tenant->id, 'dining_table_id' => $table->id, 'type' => $request, 'status' => 'open',
                    'created_at' => $now, 'updated_at' => $now]);
            }
        }
    }

    /** Keeps the open demo tables looking recent when the seeder runs again. */
    private function refreshLive(Tenant $tenant): void
    {
        $now = CarbonImmutable::now('UTC');
        foreach (self::LIVE as $i => [, $minutes]) {
            $order = DB::table('orders')->where('tenant_id', $tenant->id)->where('idempotency_key', 'demo-live-'.$i)->first();
            if (! $order || DB::table('table_sessions')->where('id', $order->table_session_id)->where('status', 'open')->doesntExist()) {
                continue;
            }
            $at = $this->ts($now->subMinutes($minutes));
            DB::table('orders')->where('id', $order->id)->update(['created_at' => $at]);
            DB::table('table_sessions')->where('id', $order->table_session_id)->update(['created_at' => $at]);
        }
    }

    private function ts(CarbonInterface $at): string
    {
        return CarbonImmutable::instance($at)->utc()->format('Y-m-d H:i:s');
    }
}
