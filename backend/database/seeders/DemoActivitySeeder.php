<?php

namespace Database\Seeders;

use App\Models\User;
use App\Modules\Billing\Models\Payment;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\Operations\Models\ServiceRequest;
use App\Modules\Ordering\BillCalculator;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\Models\TableSession;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Two weeks of fictional orders and payments plus a few live tickets for the demo restaurant.
 * Creates them once; running it again only brings the still-open demo tickets back to "just now".
 */
class DemoActivitySeeder extends Seeder
{
    private const GUESTS = ['Arif', 'Mitu', 'Shakil', 'Tasnim', 'Rumana', 'Imran', 'Priya', 'Fahim', 'Sadia', 'Zubair', 'Nabila', 'Rakib'];

    private const FLOW = ['New', 'Accepted', 'Preparing', 'Ready', 'Served', 'Completed'];

    // status, minutes ago, seats a service request
    private const LIVE = [['New', 2, null], ['Accepted', 6, null], ['Preparing', 13, 'call_server'], ['Preparing', 19, null], ['Ready', 26, null], ['Served', 48, 'bill']];

    public function run(Tenant $tenant): void
    {
        app(TenantContext::class)->runAs($tenant, function () use ($tenant) {
            if (Order::where('idempotency_key', 'like', 'demo-%')->exists()) {
                $this->refreshLive();

                return;
            }
            DB::transaction(fn () => $this->create($tenant));
        });
    }

    private function create(Tenant $tenant): void
    {
        mt_srand(20261213);
        $staff = User::where('tenant_id', $tenant->id)->where('role', 'waiter')->pluck('id')->all();
        $cooks = User::where('tenant_id', $tenant->id)->where('role', 'kitchen')->pluck('id')->all();
        $menu = MenuItem::where('is_available', true)->orderBy('id')->get()->all();
        $tables = DiningTable::where('is_active', true)->orderBy('id')->get();
        $now = CarbonImmutable::now($tenant->timezone);
        $number = max(1000, (int) Order::max('number'));
        $n = 0;

        // Past visits, oldest first, so the newest records also have the newest ids.
        for ($back = 13; $back >= 0; $back--) {
            $day = $now->subDays($back)->startOfDay();
            $busy = in_array($day->dayOfWeekIso, [5, 6], true) ? 22 : 14;
            $times = [];
            for ($i = 0; $i < $busy + mt_rand(0, 4); $i++) {
                $hour = [11, 12, 13, 13, 14, 15, 17, 18, 19, 19, 20, 20, 21, 22][mt_rand(0, 13)];
                $at = $day->setTime($hour, mt_rand(0, 59));
                if ($at->lessThan($now->subHour())) {
                    $times[] = $at;
                }
            }
            sort($times);
            foreach ($times as $at) {
                $at = $at->utc();
                $cancelled = mt_rand(1, 100) <= 4;
                $method = ['cash', 'cash', 'cash', 'card', 'card', 'online', 'online'][mt_rand(0, 6)];
                $table = $tables[mt_rand(0, $tables->count() - 1)];
                $session = TableSession::create(['dining_table_id' => $table->id, 'status' => 'closed', 'closed_at' => $at->addMinutes(55), 'created_at' => $at, 'updated_at' => $at]);
                $waiter = $staff && mt_rand(0, 2) === 0 ? $staff[array_rand($staff)] : null;
                $order = $this->order($tenant, $table, $session, $menu, ++$number, 'demo-'.++$n, $at, $cancelled ? 'Cancelled' : 'Completed', $waiter);
                $cook = $cooks ? $cooks[array_rand($cooks)] : null;
                $this->log($order, $cancelled ? ['New', 'Cancelled'] : self::FLOW, $at, $waiter, $cook);
                if (! $cancelled) {
                    $payment = Payment::create([
                        'table_session_id' => $session->id, 'method' => $method, 'status' => 'Paid',
                        'amount_minor' => $order->total_minor, 'currency' => $order->currency, 'idempotency_key' => "demo-pay-{$n}",
                        'user_id' => $method === 'online' ? null : ($staff ? $staff[array_rand($staff)] : null),
                        'paid_at' => $at->addMinutes(50), 'created_at' => $at->addMinutes(50), 'updated_at' => $at->addMinutes(50),
                    ]);
                    $order->forceFill(['payment_status' => 'Paid', 'payment_id' => $payment->id])->save();
                }
            }
        }

        // Live tickets on tables that are free right now.
        $taken = TableSession::where('status', 'open')->pluck('dining_table_id');
        $free = $tables->whereNotIn('id', $taken)->values();
        foreach (self::LIVE as $i => [$status, $minutes, $request]) {
            if (! isset($free[$i])) {
                break;
            }
            $table = $free[$i];
            $at = $now->subMinutes($minutes)->utc();
            $session = TableSession::create(['dining_table_id' => $table->id, 'status' => 'open', 'created_at' => $at, 'updated_at' => $at]);
            $order = $this->order($tenant, $table, $session, $menu, ++$number, 'demo-live-'.$i, $at, $status, null);
            $this->log($order, array_slice(self::FLOW, 0, array_search($status, self::FLOW, true) + 1), $at, null, $cooks[0] ?? null);
            if ($request) {
                ServiceRequest::create(['dining_table_id' => $table->id, 'type' => $request, 'status' => 'open']);
            }
        }
        mt_srand();
    }

    /** @param list<MenuItem> $menu */
    private function order(Tenant $tenant, DiningTable $table, TableSession $session, array $menu, int $number, string $key, CarbonImmutable $at, string $status, ?int $waiter): Order
    {
        $lines = [];
        foreach ((array) array_rand($menu, mt_rand(2, 4)) as $index) {
            $item = $menu[$index];
            $lines[] = ['item' => $item, 'qty' => mt_rand(1, 10) > 8 ? 2 : 1];
        }
        $subtotal = array_sum(array_map(fn ($l) => $l['item']->price_minor * $l['qty'], $lines));
        $totals = BillCalculator::totals($subtotal, $tenant->currency, $tenant->serviceChargeBps(), $tenant->taxBps(), $tenant->dutyBps());

        $order = Order::create([
            'table_session_id' => $session->id, 'dining_table_id' => $table->id, 'table_name' => $table->name, 'number' => $number,
            'customer_name' => self::GUESTS[mt_rand(0, count(self::GUESTS) - 1)], 'customer_phone' => '01700000000',
            'status' => $status, 'payment_status' => 'Unpaid', 'currency' => $tenant->currency,
            'subtotal_minor' => $totals['subtotal'], 'service_charge_minor' => $totals['service_charge'], 'duty_minor' => $totals['duty'],
            'tax_minor' => $totals['tax'], 'total_minor' => $totals['total'],
            'service_charge_bps' => $tenant->serviceChargeBps(), 'duty_bps' => $tenant->dutyBps(), 'tax_bps' => $tenant->taxBps(),
            'eta_minutes' => max(array_map(fn ($l) => (int) $l['item']->prep_minutes, $lines)) ?: null,
            'cancel_reason' => $status === 'Cancelled' ? 'Guest changed their mind' : null,
            'placed_by_user_id' => $waiter, 'idempotency_key' => $key, 'request_hash' => hash('sha256', $key),
            'created_at' => $at, 'updated_at' => $at,
        ]);
        foreach ($lines as $line) {
            OrderItem::create([
                'order_id' => $order->id, 'menu_item_id' => $line['item']->id, 'name' => $line['item']->name_en,
                'unit_price_minor' => $line['item']->price_minor, 'qty' => $line['qty'], 'choices' => [],
                'created_at' => $at, 'updated_at' => $at,
            ]);
        }

        return $order;
    }

    /** @param list<string> $statuses */
    private function log(Order $order, array $statuses, CarbonImmutable $at, ?int $waiter, ?int $cook): void
    {
        $from = null;
        foreach ($statuses as $step => $to) {
            $when = $at->addMinutes($step * 4);
            if ($when->isFuture()) {
                $when = CarbonImmutable::now();
            }
            OrderStatusLog::create(['order_id' => $order->id, 'from_status' => $from, 'to_status' => $to,
                'user_id' => $from === null ? $waiter : $cook, 'created_at' => $when, 'updated_at' => $when]);
            $from = $to;
        }
    }

    private function refreshLive(): void
    {
        foreach (self::LIVE as $i => [, $minutes]) {
            $order = Order::where('idempotency_key', 'demo-live-'.$i)->first();
            if (! $order || ! TableSession::whereKey($order->table_session_id)->where('status', 'open')->exists()) {
                continue;
            }
            $at = CarbonImmutable::now()->subMinutes($minutes);
            $order->forceFill(['created_at' => $at])->save();
            TableSession::whereKey($order->table_session_id)->update(['created_at' => $at]);
        }
    }
}
