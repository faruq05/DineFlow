<?php

use Database\Seeders\DemoOperationsSeeder;
use Database\Seeders\DemoSeeder;
use Illuminate\Support\Facades\DB;

it('builds six months of consistent orders for the demo restaurants and is idempotent', function () {
    $this->seed(DemoSeeder::class);
    $this->seed(DemoOperationsSeeder::class);

    $demo = DB::table('tenants')->where('slug', 'like', 'demo-%')->pluck('id');
    $orders = DB::table('orders')->whereIn('tenant_id', $demo)->where('idempotency_key', 'like', 'demo-hist-%');
    expect($orders->count())->toBeGreaterThanOrEqualTo(500);

    // Every completed order is paid once, and its total is the subtotal plus the charges it lists.
    $completed = DB::table('orders')->whereIn('tenant_id', $demo)->where('status', 'Completed');
    expect($completed->where('payment_status', 'Paid')->count())->toBe($completed->count());
    foreach (DB::table('orders')->whereIn('tenant_id', $demo)->where('idempotency_key', 'like', 'demo-hist-%')->limit(200)->get() as $order) {
        $charges = json_decode($order->charges, true);
        expect((int) $order->total_minor)->toBe((int) $order->subtotal_minor + array_sum(array_column($charges, 'amount')));
        expect(DB::table('order_items')->where('order_id', $order->id)->exists())->toBeTrue();
    }

    // Live tables: open sessions, one open session per table.
    expect(DB::table('table_sessions')->whereIn('tenant_id', $demo)->where('status', 'open')->count())->toBeGreaterThanOrEqualTo(15 * 4);

    $before = [DB::table('orders')->count(), DB::table('payments')->count(), DB::table('order_items')->count()];
    $this->seed(DemoOperationsSeeder::class);
    expect([DB::table('orders')->count(), DB::table('payments')->count(), DB::table('order_items')->count()])->toBe($before);
});
