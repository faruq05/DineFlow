<?php

use App\Models\User;
use App\Modules\Tenancy\Models\Tenant;

// Reuses dinerSetup / verifyPhone / orderBody from OrderingTest.

function placeOrder(array $s, string $key): array
{
    $cart = guestWithCart($s);
    $res = test()->postJson("/api/v1/t/{$s['token']}/orders", orderBody($cart, verifyPhone($s['token'], $cart['guest'])), $cart['guest'] + ['Idempotency-Key' => $key])
        ->assertCreated();

    return ['id' => $res->json('order.id'), 'track' => $res->json('track_token'), 'total' => $res->json('order.totals.total')];
}

function staffHeaders(string $role, string $slug = 'urban-plate'): array
{
    $user = User::factory()->make();
    $user->tenant_id = Tenant::where('slug', $slug)->value('id');
    $user->role = $role;
    $user->save();

    return ['Authorization' => 'Bearer '.$user->createToken('t')->plainTextToken];
}

/** DineFlow's per-restaurant switch. */
function onlinePayments(bool $on): void
{
    Tenant::where('slug', 'urban-plate')->update(['online_payments_enabled' => $on]);
}

it('adds supplementary duty on the food subtotal and taxes it', function () {
    $s = dinerSetup();
    $this->patchJson('/api/v1/dashboard/settings', ['charges' => [
        ['name' => 'Service charge', 'rate_bps' => 500, 'on' => 'food'],
        ['name' => 'Supplementary duty', 'rate_bps' => 1000, 'on' => 'food'],
        ['name' => 'VAT', 'rate_bps' => 500, 'on' => 'running'],
    ]], $s['h'])->assertOk()->assertJsonPath('data.charges.1.rate_bps', 1000);

    $this->postJson("/api/v1/t/{$s['token']}/quote", ['lines' => [['item_id' => $s['burger'], 'qty' => 1, 'choices' => ['patty' => ['single']]]]])
        ->assertOk()
        ->assertJsonPath('totals.subtotal', 45000)
        ->assertJsonPath('totals.charges.0.amount', 2250)
        ->assertJsonPath('totals.charges.1.amount', 4500)
        ->assertJsonPath('totals.charges.2.amount', 2588)   // 5% of 51750
        ->assertJsonPath('totals.total', 54338);
});

it('settles a table once, closes it and ignores a repeat', function () {
    $s = dinerSetup();
    $order = placeOrder($s, 'key-bill-0001');
    serve($s, $order['id']);
    $waiter = staffHeaders('waiter');

    $bill = $this->getJson('/api/v1/dashboard/bills', $waiter)->assertOk()->assertJsonCount(1, 'data')->json('data.0');
    expect($bill['totals']['due'])->toBe($order['total']);

    $url = "/api/v1/dashboard/bills/{$bill['id']}/settle";
    $this->postJson($url, ['method' => 'cash'], $waiter)->assertStatus(422); // no key
    $first = $this->postJson($url, ['method' => 'cash'], $waiter + ['Idempotency-Key' => 'settle-000001'])
        ->assertOk()->assertJsonPath('payment.amount', $order['total']);
    $this->postJson($url, ['method' => 'cash'], $waiter + ['Idempotency-Key' => 'settle-000001'])
        ->assertOk()->assertJsonPath('payment.id', $first->json('payment.id'));
    $this->postJson($url, ['method' => 'cash'], $waiter + ['Idempotency-Key' => 'settle-000002'])->assertStatus(409);

    $this->getJson('/api/v1/dashboard/bills', $waiter)->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/dashboard/reports/daily', $s['h'])->assertOk()
        ->assertJsonPath('data.paid.cash', $order['total'])->assertJsonPath('data.orders', 1);
});

it('does not let the kitchen take money or a waiter see reports', function () {
    $s = dinerSetup();
    $kitchen = staffHeaders('kitchen');
    $waiter = staffHeaders('waiter');

    $this->getJson('/api/v1/dashboard/bills', $kitchen)->assertForbidden();
    $this->getJson('/api/v1/dashboard/reports/daily', $waiter)->assertForbidden();
    $this->postJson('/api/v1/dashboard/staff', ['name' => 'X', 'email' => 'x@example.test', 'password' => 'long-enough-1', 'role' => 'waiter'], $waiter)->assertForbidden();
    $this->postJson('/api/v1/dashboard/staff', ['name' => 'X', 'email' => 'x@example.test', 'password' => 'long-enough-1', 'role' => 'owner'], $s['h'])->assertStatus(422);
});

/** Walk an order through the kitchen to the table. */
function serve(array $s, string $orderId): void
{
    foreach (['Accepted', 'Preparing', 'Ready', 'Served'] as $status) {
        test()->patchJson("/api/v1/dashboard/orders/$orderId/status", ['status' => $status], $s['h'])->assertOk();
    }
}

it('pays the whole table bill at once, including what was ordered later', function () {
    $s = dinerSetup();
    onlinePayments(true);
    $first = placeOrder($s, 'key-whole-0001');
    serve($s, $first['id']);
    $this->travel(2)->minutes(); // one code a minute per phone
    $second = placeOrder($s, 'key-whole-0002');
    $base = "/api/v1/t/{$s['token']}/orders/{$first['id']}";
    $track = ['X-Track-Token' => $first['track']];

    $this->getJson("$base/bill")->assertNotFound(); // no track token
    $bill = $this->getJson("$base/bill", $track)->assertOk()
        ->assertJsonCount(2, 'bill.orders')->assertJsonPath('bill.can_pay', false)
        ->assertJsonMissingPath('bill.orders.0.customer')->json('bill');
    expect($bill['due'])->toBe($bill['totals']['total']);
    $this->postJson("$base/payments", [], $track + ['Idempotency-Key' => 'pay-whole-0001'])->assertStatus(409);

    serve($s, $second['id']);
    $payment = $this->postJson("$base/payments", [], $track + ['Idempotency-Key' => 'pay-whole-0001'])->assertCreated()
        ->assertJsonPath('payment.amount', $bill['due'])->json('payment.id');
    $this->postJson("$base/payments/$payment/confirm", ['outcome' => 'success'], $track)->assertOk();
    $this->getJson("$base/bill", $track)->assertJsonPath('bill.due', 0)->assertJsonPath('bill.can_pay', false)
        ->assertJsonPath('bill.orders.0.payment_status', 'Paid')->assertJsonPath('bill.orders.1.payment_status', 'Paid');
});

it('marks an online payment paid only after server confirmation, then allows refund before cancel', function () {
    $s = dinerSetup();
    onlinePayments(true);
    $order = placeOrder($s, 'key-bill-0002');
    $base = "/api/v1/t/{$s['token']}/orders/{$order['id']}";
    $headers = ['X-Track-Token' => $order['track'], 'Idempotency-Key' => 'pay-000000001'];

    $this->postJson("$base/payments", [], ['Idempotency-Key' => 'pay-000000001'])->assertNotFound(); // no track token
    // Payment opens once everything has been served.
    $this->postJson("$base/payments", [], $headers)->assertStatus(409);
    serve($s, $order['id']);
    $payment = $this->postJson("$base/payments", [], $headers)->assertCreated()
        ->assertJsonPath('payment.status', 'Pending')->json('payment.id');
    $this->getJson($base, $headers)->assertJsonPath('order.payment_status', 'Pending');

    $this->postJson("$base/payments/$payment/confirm", ['outcome' => 'success'], $headers)->assertOk()
        ->assertJsonPath('order.payment_status', 'Paid');
    $this->postJson("$base/payments", [], ['X-Track-Token' => $order['track'], 'Idempotency-Key' => 'pay-000000002'])->assertStatus(409);

    $this->postJson("/api/v1/dashboard/payments/$payment/refund", ['reason' => 'Out of fish'], $s['h'])->assertOk()
        ->assertJsonPath('payment.status', 'Refunded');
});

it('will not settle or close a table until everything is served', function () {
    $s = dinerSetup();
    $order = placeOrder($s, 'key-bill-0009');
    $session = $this->getJson('/api/v1/dashboard/bills', $s['h'])->json('data.0.id');
    $settle = fn () => $this->postJson("/api/v1/dashboard/bills/$session/settle", ['method' => 'cash'], $s['h'] + ['Idempotency-Key' => 'settle-000009']);

    $settle()->assertStatus(409);
    $this->getJson('/api/v1/dashboard/bills', $s['h'])->assertJsonCount(1, 'data')->assertJsonPath('data.0.totals.due', $order['total']);
    serve($s, $order['id']);
    $settle()->assertOk()->assertJsonPath('payment.status', 'Paid');
});

it('takes one review per served order and keeps it to its own restaurant', function () {
    $a = dinerSetup('Alpha Grill');
    $b = dinerSetup('Beta Kitchen');
    $order = placeOrder($a, 'key-review-0001');
    $url = "/api/v1/t/{$a['token']}/orders/{$order['id']}/review";
    $track = ['X-Track-Token' => $order['track']];
    $body = ['rating' => 5, 'comment' => 'Lovely'];

    $this->postJson($url, $body, $track)->assertStatus(409); // not served yet
    serve($a, $order['id']);
    $this->postJson($url, $body)->assertNotFound(); // no track token
    $this->postJson("/api/v1/t/{$b['token']}/orders/{$order['id']}/review", $body, $track)->assertNotFound();
    $this->postJson($url, ['rating' => 6], $track)->assertStatus(422);
    $this->postJson($url, $body, $track)->assertCreated()->assertJsonPath('order.review.rating', 5);
    $this->postJson($url, ['rating' => 1], $track)->assertStatus(409);

    $this->getJson('/api/v1/dashboard/orders', $a['h'])->assertJsonPath('data.0.review.comment', 'Lovely');
    $this->getJson('/api/v1/dashboard/reports/daily', $a['h'])->assertJsonPath('data.reviews.0.rating', 5);
    $this->getJson('/api/v1/dashboard/reports/daily', $b['h'])->assertOk()->assertJsonCount(0, 'data.reviews');

    $this->getJson('/api/v1/dashboard/reviews', $a['h'])->assertOk()
        ->assertJsonPath('data.0.comment', 'Lovely')
        ->assertJsonPath('data.0.order.id', $order['id'])
        ->assertJsonStructure(['data' => [['rating', 'at', 'order' => ['customer' => ['name', 'phone'], 'items', 'totals']]]]);
    $this->getJson('/api/v1/dashboard/reviews', $b['h'])->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/dashboard/reviews', staffHeaders('waiter'))->assertForbidden();
});

it('shares one cart per table and stops the same lines being ordered twice', function () {
    $s = dinerSetup();
    $url = "/api/v1/t/{$s['token']}/cart";
    $a = guestAt($s['token']);
    $b = guestAt($s['token']);

    $this->postJson($url, ['item_id' => $s['tea'], 'qty' => 1, 'name' => 'Rafi'], $a)->assertCreated();
    $this->postJson($url, ['item_id' => $s['tea'], 'qty' => 2, 'name' => 'Rafi'], $a)->assertCreated()->assertJsonCount(1, 'lines');
    $seen = $this->getJson($url, $b)->assertOk()
        ->assertJsonPath('lines.0.qty', 3)->assertJsonPath('lines.0.mine', false)->assertJsonPath('diners', 2)
        ->assertJsonMissingPath('lines.0.diner_key');

    $ids = [$seen->json('lines.0.id')];
    $body = ['name' => 'Rafi', 'phone' => '01712345678', 'verification_token' => verifyPhone($s['token'], $a), 'cart_line_ids' => $ids];
    $orders = "/api/v1/t/{$s['token']}/orders";
    // B (verified with another number) cannot order A's line, and A's order then empties the shared cart.
    $bBody = array_merge($body, ['phone' => '01812345678', 'verification_token' => verifyPhone($s['token'], $b, '01812345678')]);
    $this->postJson($orders, $bBody, $b + ['Idempotency-Key' => 'key-cart-0003'])->assertStatus(409);
    $this->postJson($orders, $body, $a + ['Idempotency-Key' => 'key-cart-0001'])->assertCreated();
    $this->postJson($orders, $body, $a + ['Idempotency-Key' => 'key-cart-0002'])->assertStatus(409);
    $this->getJson($url, $b)->assertJsonCount(0, 'lines');
});

it('raises a table call once and lets staff clear it', function () {
    $s = dinerSetup();
    $url = "/api/v1/t/{$s['token']}/requests";
    $this->postJson($url, ['type' => 'call_server'])->assertCreated();
    $this->postJson($url, ['type' => 'call_server'])->assertCreated();

    $id = $this->getJson('/api/v1/dashboard/requests', $s['h'])->assertJsonCount(1, 'data')->assertJsonPath('data.0.table', 'T1')->json('data.0.id');
    $this->patchJson("/api/v1/dashboard/requests/$id", [], $s['h'])->assertNoContent();
    $this->getJson('/api/v1/dashboard/requests', $s['h'])->assertJsonCount(0, 'data');
});

it('lets a waiter take an order for a table', function () {
    $s = dinerSetup();
    $table = $this->getJson('/api/v1/dashboard/tables', $s['h'])->json('data.0.id');
    $this->postJson('/api/v1/dashboard/orders', ['table_id' => $table, 'lines' => [['item_id' => $s['tea'], 'qty' => 2]]],
        staffHeaders('waiter') + ['Idempotency-Key' => 'key-staff-001'])
        ->assertCreated()->assertJsonPath('data.status', 'New')->assertJsonPath('data.totals.subtotal', 6666);
});

it('cross-tenant: bills, payments, carts, calls, stock and expenses stay private', function () {
    $a = dinerSetup('Alpha Grill');
    $b = dinerSetup('Beta Kitchen');
    $order = placeOrder($a, 'key-cross-001');
    $this->postJson("/api/v1/t/{$a['token']}/requests", ['type' => 'bill'])->assertCreated();
    $diner = guestAt($a['token']);
    $line = $this->postJson("/api/v1/t/{$a['token']}/cart", ['item_id' => $a['tea'], 'qty' => 1], $diner)->json('lines.0.id');
    $stock = $this->postJson('/api/v1/dashboard/stock', ['name' => 'Rice', 'unit' => 'kg', 'quantity' => 5, 'par_level' => 10], $a['h'])->assertCreated()->json('data.id');
    $expense = $this->postJson('/api/v1/dashboard/expenses', ['description' => 'Fish', 'category' => 'Ingredients', 'amount_minor' => 5000, 'spent_on' => '2026-01-05'], $a['h'])->assertCreated()->json('data.id');
    $session = $this->getJson('/api/v1/dashboard/bills', $a['h'])->json('data.0.id');
    $request = $this->getJson('/api/v1/dashboard/requests', $a['h'])->json('data.0.id');
    $table = $this->getJson('/api/v1/dashboard/tables', $a['h'])->json('data.0.id');

    foreach (['bills', 'requests', 'stock', 'expenses', 'payments', 'activity'] as $path) {
        $this->getJson("/api/v1/dashboard/$path", $b['h'])->assertOk()->assertJsonCount(0, 'data');
    }
    $this->postJson("/api/v1/dashboard/bills/$session/settle", ['method' => 'cash'], $b['h'] + ['Idempotency-Key' => 'settle-cross1'])->assertNotFound();
    $this->patchJson("/api/v1/dashboard/requests/$request", [], $b['h'])->assertNotFound();
    $this->patchJson("/api/v1/dashboard/stock/$stock", ['quantity' => 0], $b['h'])->assertNotFound();
    $this->deleteJson("/api/v1/dashboard/expenses/$expense", [], $b['h'])->assertNotFound();
    $this->patchJson("/api/v1/dashboard/tables/$table", ['area' => 'x'], $b['h'])->assertNotFound();
    $this->postJson('/api/v1/dashboard/orders', ['table_id' => $table, 'lines' => [['item_id' => $b['tea'], 'qty' => 1]]], $b['h'] + ['Idempotency-Key' => 'key-cross-002'])->assertNotFound();
    $this->patchJson("/api/v1/t/{$b['token']}/cart/$line", ['qty' => 0], $diner)->assertStatus(401);
    $this->postJson("/api/v1/t/{$b['token']}/orders/{$order['id']}/payments", [], ['X-Track-Token' => $order['track'], 'Idempotency-Key' => 'pay-cross-001'])->assertNotFound();

    // The owner of the data still can.
    $this->patchJson("/api/v1/dashboard/stock/$stock", ['quantity' => 8], $a['h'])->assertOk()->assertJsonPath('data.quantity', 8);
    $this->patchJson("/api/v1/dashboard/requests/$request", [], $a['h'])->assertNoContent();
    $this->patchJson("/api/v1/t/{$a['token']}/cart/$line", ['qty' => 0], $diner)->assertOk();
    $this->deleteJson("/api/v1/dashboard/expenses/$expense", [], $a['h'])->assertNoContent();
    $this->patchJson("/api/v1/dashboard/tables/$table", ['area' => 'Patio'], $a['h'])->assertOk()->assertJsonPath('data.area', 'Patio');
    serve($a, $order['id']);
    $this->postJson("/api/v1/dashboard/bills/$session/settle", ['method' => 'card'], $a['h'] + ['Idempotency-Key' => 'settle-cross2'])->assertOk();
});

it('keeps a table history that staff see and other restaurants do not', function () {
    $a = dinerSetup('Alpha Grill');
    $b = dinerSetup('Beta Kitchen');
    $order = placeOrder($a, 'key-history-0001');
    serve($a, $order['id']);
    $session = $this->getJson('/api/v1/dashboard/bills', $a['h'])->json('data.0.id');
    $this->postJson("/api/v1/dashboard/bills/$session/settle", ['method' => 'cash'], $a['h'] + ['Idempotency-Key' => 'settle-history1'])->assertOk();

    // Gone from the live board once settled, still in the day's history.
    $this->getJson('/api/v1/dashboard/orders', $a['h'])->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/dashboard/orders/history', $a['h'])->assertOk()
        ->assertJsonPath('data.0.id', $order['id'])->assertJsonPath('data.0.status', 'Completed')->assertJsonPath('data.0.payment_status', 'Paid');
    $this->getJson('/api/v1/dashboard/orders/history?date=2001-01-01', $a['h'])->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/dashboard/orders/history', $b['h'])->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/dashboard/orders/history', staffHeaders('kitchen'))->assertForbidden();
});

it('refuses guest online payment while DineFlow has it switched off', function () {
    $s = dinerSetup();
    $order = placeOrder($s, 'key-off-0001');
    serve($s, $order['id']);
    $base = "/api/v1/t/{$s['token']}/orders/{$order['id']}";
    $headers = ['X-Track-Token' => $order['track'], 'Idempotency-Key' => 'pay-off-000001'];
    onlinePayments(false);

    $this->getJson("/api/v1/t/{$s['token']}")->assertOk()->assertJsonPath('online_payments', false);
    $this->postJson("$base/payments", [], $headers)->assertNotFound();

    onlinePayments(true);
    $this->getJson("/api/v1/t/{$s['token']}")->assertJsonPath('online_payments', true);
    $payment = $this->postJson("$base/payments", [], $headers)->assertCreated()->json('payment.id');
    onlinePayments(false);
    $this->postJson("$base/payments/$payment/confirm", ['outcome' => 'success'], $headers)->assertNotFound();
});
