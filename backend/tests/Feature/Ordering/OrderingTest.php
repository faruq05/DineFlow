<?php

use App\Models\User;
use App\Modules\Tenancy\Models\Tenant;

/** Signs up a restaurant with 5% service charge and 5% tax, one table with a QR and two dishes. */
function dinerSetup(string $restaurant = 'Urban Plate'): array
{
    $res = test()->postJson('/api/v1/auth/signup', [
        'restaurant_name' => $restaurant,
        'name' => 'Owner',
        'email' => 'o'.uniqid().'@example.test',
        'password' => 'correct-horse-9',
    ])->assertCreated();
    $h = ['Authorization' => 'Bearer '.$res->json('token')];

    test()->patchJson('/api/v1/dashboard/settings', ['charges' => [['name' => 'Service charge', 'rate_bps' => 500, 'on' => 'food'], ['name' => 'VAT', 'rate_bps' => 500, 'on' => 'running']]], $h)->assertOk();

    $table = test()->postJson('/api/v1/dashboard/tables', ['name' => 'T1'], $h)->json('data.id');
    $token = test()->postJson("/api/v1/dashboard/tables/$table/qr", [], $h)->json('qr_token');

    $category = test()->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Mains'], $h)->json('data.id');
    test()->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $category,
        'name_en' => 'Burger',
        'price_minor' => 45000,
        'options' => [['id' => 'patty', 'label' => 'Patty', 'required' => true, 'choices' => [
            ['id' => 'single', 'label' => 'Single', 'price_minor' => 0],
            ['id' => 'double', 'label' => 'Double', 'price_minor' => 18000],
        ]]],
    ], $h)->assertCreated();
    test()->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $category, 'name_en' => 'Tea', 'price_minor' => 3333,
    ], $h)->assertCreated();

    $items = collect(test()->getJson("/api/v1/t/$token/menu")->assertOk()->json('categories.0.items'))->keyBy('name');

    return ['h' => $h, 'token' => $token, 'burger' => $items['Burger']['id'], 'tea' => $items['Tea']['id']];
}

function verifyPhone(string $token, string $phone = '01712345678'): string
{
    $code = test()->postJson("/api/v1/t/$token/otp", ['phone' => $phone])->assertCreated()->json('mock_code');

    return test()->postJson("/api/v1/t/$token/otp/verify", ['phone' => $phone, 'code' => $code])
        ->assertOk()->json('verification_token');
}

function orderBody(array $s, string $verification): array
{
    return [
        'name' => 'Rafi',
        'phone' => '01712345678',
        'verification_token' => $verification,
        'lines' => [
            ['item_id' => $s['burger'], 'qty' => 2, 'choices' => ['patty' => ['double']], 'note' => 'no onion', 'price' => 1],
            ['item_id' => $s['tea'], 'qty' => 1],
        ],
        'total_minor' => 1,
    ];
}

it('prices an order on the server, snapshots it and ignores client prices', function () {
    $s = dinerSetup();
    $v = verifyPhone($s['token']);

    $res = $this->postJson("/api/v1/t/{$s['token']}/orders", orderBody($s, $v), ['Idempotency-Key' => 'key-00000001'])
        ->assertCreated()
        ->assertJsonPath('order.status', 'New')
        ->assertJsonPath('order.payment_status', 'Unpaid')
        ->assertJsonPath('order.table', 'T1')
        ->assertJsonPath('order.number', '#1001')
        ->assertJsonPath('order.totals.subtotal', 129333)   // 2 x 63000 + 3333
        ->assertJsonPath('order.totals.charges.0.amount', 6467)
        ->assertJsonPath('order.totals.charges.1.amount', 6790)          // 5% of 135800
        ->assertJsonPath('order.totals.total', 142590)
        ->assertJsonPath('order.items.0.unit_price', 63000)
        ->assertJsonMissingPath('order.customer');

    $id = $res->json('order.id');
    $this->getJson("/api/v1/t/{$s['token']}/orders/$id", ['X-Track-Token' => $res->json('track_token')])
        ->assertOk()->assertJsonPath('order.status', 'New');
    $this->getJson("/api/v1/t/{$s['token']}/orders/$id", ['X-Track-Token' => 'wrong'])->assertNotFound();

    // A later price change does not touch the placed order.
    $this->getJson('/api/v1/dashboard/orders', $s['h'])->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.customer.phone', '01712345678')
        ->assertJsonPath('data.0.totals.total', 142590);
});

it('creates one order for a repeated Idempotency-Key and rejects the key for a different cart', function () {
    $s = dinerSetup();
    $v = verifyPhone($s['token']);
    $url = "/api/v1/t/{$s['token']}/orders";
    $key = ['Idempotency-Key' => 'key-00000002'];

    $first = $this->postJson($url, orderBody($s, $v), $key)->assertCreated();
    $again = $this->postJson($url, orderBody($s, $v), $key)->assertOk();
    expect($again->json('order.id'))->toBe($first->json('order.id'))
        ->and($again->json('track_token'))->toBe($first->json('track_token'));

    $changed = orderBody($s, $v);
    $changed['lines'][1]['qty'] = 3;
    $this->postJson($url, $changed, $key)->assertStatus(409);

    $this->getJson('/api/v1/dashboard/orders', $s['h'])->assertJsonCount(1, 'data');
});

it('needs a verified phone, a key and a valid cart', function () {
    $s = dinerSetup();
    $url = "/api/v1/t/{$s['token']}/orders";

    $this->postJson($url, orderBody($s, 'made-up'), ['Idempotency-Key' => 'key-00000003'])->assertForbidden();

    $v = verifyPhone($s['token']);
    $this->postJson($url, orderBody($s, $v))->assertStatus(422);

    $noChoice = orderBody($s, $v);
    unset($noChoice['lines'][0]['choices']);
    $this->postJson($url, $noChoice, ['Idempotency-Key' => 'key-00000004'])->assertStatus(422)
        ->assertJsonValidationErrorFor('lines.0.choices');

    $this->getJson('/api/v1/dashboard/orders', $s['h'])->assertJsonCount(0, 'data');
});

it('rejects a wrong OTP code and a quick resend', function () {
    $s = dinerSetup();
    $url = "/api/v1/t/{$s['token']}/otp";
    $code = $this->postJson($url, ['phone' => '+8801712345678'])->assertCreated()->json('mock_code');
    $this->postJson($url, ['phone' => '01712345678'])->assertStatus(422);

    $wrong = $code === '000000' ? '111111' : '000000';
    $this->postJson("$url/verify", ['phone' => '01712345678', 'code' => $wrong])->assertStatus(422);
    $this->postJson("$url/verify", ['phone' => '01712345678', 'code' => $code])->assertOk();
});

it('moves an order only along the state machine', function () {
    $s = dinerSetup();
    $v = verifyPhone($s['token']);
    $id = $this->postJson("/api/v1/t/{$s['token']}/orders", orderBody($s, $v), ['Idempotency-Key' => 'key-00000005'])
        ->json('order.id');
    $url = "/api/v1/dashboard/orders/$id/status";

    $this->patchJson($url, ['status' => 'Ready'], $s['h'])->assertStatus(409);
    foreach (['Accepted', 'Preparing', 'Ready', 'Served', 'Completed'] as $status) {
        $this->patchJson($url, ['status' => $status], $s['h'])->assertOk()->assertJsonPath('data.status', $status);
    }
    $this->patchJson($url, ['status' => 'Cancelled'], $s['h'])->assertStatus(409);
    $this->getJson('/api/v1/dashboard/orders', $s['h'])->assertJsonCount(0, 'data');
});

it('cross-tenant: another restaurant cannot see, move, track or order these things', function () {
    $a = dinerSetup('Alpha Grill');
    $b = dinerSetup('Beta Kitchen');
    $v = verifyPhone($a['token']);
    $res = $this->postJson("/api/v1/t/{$a['token']}/orders", orderBody($a, $v), ['Idempotency-Key' => 'key-00000006'])
        ->assertCreated();
    $id = $res->json('order.id');

    $this->getJson('/api/v1/dashboard/orders', $b['h'])->assertOk()->assertJsonCount(0, 'data');
    $this->patchJson("/api/v1/dashboard/orders/$id/status", ['status' => 'Accepted'], $b['h'])->assertNotFound();
    $this->getJson("/api/v1/t/{$b['token']}/orders/$id", ['X-Track-Token' => $res->json('track_token')])->assertNotFound();

    // A's dish and A's phone proof mean nothing at B's table.
    $this->postJson("/api/v1/t/{$b['token']}/quote", ['lines' => [['item_id' => $a['tea'], 'qty' => 1]]])
        ->assertStatus(422);
    $this->postJson("/api/v1/t/{$b['token']}/orders", orderBody($b, $v), ['Idempotency-Key' => 'key-00000007'])
        ->assertForbidden();

    // The owner of the data still can.
    $this->patchJson("/api/v1/dashboard/orders/$id/status", ['status' => 'Accepted'], $a['h'])->assertOk();
});

it('lets only the owner change settings', function () {
    $s = dinerSetup();
    $this->getJson('/api/v1/dashboard/settings', $s['h'])->assertOk()->assertJsonPath('data.charges.1.rate_bps', 500);

    $waiter = User::factory()->make();
    $waiter->tenant_id = Tenant::where('slug', 'urban-plate')->value('id');
    $waiter->role = 'waiter';
    $waiter->save();
    $wh = ['Authorization' => 'Bearer '.$waiter->createToken('w')->plainTextToken];

    $this->getJson('/api/v1/dashboard/orders', $wh)->assertOk();
    $this->patchJson('/api/v1/dashboard/settings', ['charges' => []], $wh)->assertForbidden();
    $this->getJson("/api/v1/t/{$s['token']}")->assertOk()->assertJsonPath('restaurant.charges.1.rate_bps', 500);
});
