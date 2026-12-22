<?php

use App\Models\User;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/** A signed-in staff member of the same restaurant with the given role. */
function staffOf(string $role, string $slug = 'urban-plate'): array
{
    $user = User::factory()->make();
    $user->tenant_id = Tenant::where('slug', $slug)->value('id');
    $user->role = $role;
    $user->save();

    return ['Authorization' => 'Bearer '.$user->createToken('t')->plainTextToken];
}

/** A guest orders two double burgers and a tea, the owner accepts it. Returns what each test needs. */
function acceptedOrder(array $s): array
{
    $cart = guestWithCart($s);
    $res = test()->postJson("/api/v1/t/{$s['token']}/orders", orderBody($cart, verifyPhone($s['token'], $cart['guest'])), $cart['guest'] + ['Idempotency-Key' => 'dish-'.bin2hex(random_bytes(6))])->assertCreated();
    $order = ['id' => $res->json('order.id'), 'track' => $res->json('track_token'), 'total' => $res->json('order.totals.total')];
    $order['items'] = collect($res->json('order.items'))->keyBy('name')->map(fn ($i) => $i['id'])->all();
    test()->patchJson("/api/v1/dashboard/orders/{$order['id']}/status", ['status' => 'Accepted'], $s['h'])->assertOk();

    return $order;
}

function dish(array $s, array $order, string $to, ?int $qty, string $name = 'Burger', ?array $headers = null): TestResponse
{
    $body = array_filter(['to' => $to, 'qty' => $qty], fn ($v) => $v !== null);

    return test()->patchJson("/api/v1/dashboard/orders/{$order['id']}/items/{$order['items'][$name]}", $body, $headers ?? $s['h']);
}

function orderStatus(array $s, array $order): array
{
    return test()->getJson("/api/v1/t/{$s['token']}/orders/{$order['id']}", ['X-Track-Token' => $order['track']])->assertOk()->json('order');
}

it('moves a dish one stage at a time, with partial quantities, and the order follows its dishes', function () {
    $s = dinerSetup();
    $o = acceptedOrder($s);

    dish($s, $o, 'preparing', null)->assertOk()->assertJsonPath('data.status', 'Preparing')->assertJsonPath('data.items.0.progress.preparing', 2);
    expect(orderStatus($s, $o)['status'])->toBe('Preparing');

    dish($s, $o, 'ready', 1)->assertOk()
        ->assertJsonPath('data.items.0.status', 'Preparing')
        ->assertJsonPath('data.items.0.progress.ready', 1)
        ->assertJsonPath('data.status', 'Preparing');

    dish($s, $o, 'ready', null)->assertOk()->assertJsonPath('data.items.0.status', 'Ready');
    dish($s, $o, 'preparing', null, 'Tea')->assertOk();
    dish($s, $o, 'ready', null, 'Tea')->assertOk()->assertJsonPath('data.status', 'Ready');
    expect(orderStatus($s, $o)['status'])->toBe('Ready');

    dish($s, $o, 'served', 1)->assertOk()->assertJsonPath('data.items.0.progress.served', 1)->assertJsonPath('data.status', 'Ready');
    dish($s, $o, 'served', null)->assertOk()->assertJsonPath('data.items.0.status', 'Served');
    dish($s, $o, 'served', null, 'Tea')->assertOk()->assertJsonPath('data.status', 'Served');
    expect(orderStatus($s, $o)['status'])->toBe('Served');
});

it('refuses dish moves before the order is accepted', function () {
    $s = dinerSetup();
    $cart = guestWithCart($s);
    $res = test()->postJson("/api/v1/t/{$s['token']}/orders", orderBody($cart, verifyPhone($s['token'], $cart['guest'])), $cart['guest'] + ['Idempotency-Key' => 'dish-'.bin2hex(random_bytes(6))])->assertCreated();
    $new = ['id' => $res->json('order.id'), 'track' => $res->json('track_token'), 'total' => 0, 'items' => collect($res->json('order.items'))->keyBy('name')->map(fn ($i) => $i['id'])->all()];

    dish($s, $new, 'preparing', null)->assertConflict();
});

it('refuses moves that skip a stage or exceed the units', function () {
    $s = dinerSetup();
    $o = acceptedOrder($s);
    dish($s, $o, 'ready', null)->assertConflict();           // skips Preparing
    dish($s, $o, 'preparing', 3)->assertConflict();          // only 2 units
    dish($s, $o, 'preparing', 0)->assertUnprocessable();
    dish($s, $o, 'preparing', 1)->assertOk();
    dish($s, $o, 'ready', 2)->assertConflict();              // only 1 is cooking
    dish($s, $o, 'served', null)->assertConflict();          // nothing ready yet
});

it('moves every dish when the whole order moves, and the bill stays the same', function () {
    $s = dinerSetup();
    $o = acceptedOrder($s);

    $this->patchJson("/api/v1/dashboard/orders/{$o['id']}/status", ['status' => 'Preparing'], $s['h'])->assertOk();
    $this->patchJson("/api/v1/dashboard/orders/{$o['id']}/status", ['status' => 'Ready'], $s['h'])->assertOk();
    $items = collect($this->getJson("/api/v1/t/{$s['token']}/orders/{$o['id']}", ['X-Track-Token' => $o['track']])->json('order.items'));
    expect($items->pluck('status')->unique()->all())->toBe(['Ready']);

    $this->patchJson("/api/v1/dashboard/orders/{$o['id']}/status", ['status' => 'Served'], $s['h'])->assertOk();
    $order = orderStatus($s, $o);
    expect($order['status'])->toBe('Served')
        ->and(collect($order['items'])->pluck('progress.served')->all())->toBe([2, 1])
        ->and($order['totals']['total'])->toBe($o['total']);
});

it('keeps the bill closed until every dish is served', function () {
    $s = dinerSetup();
    $o = acceptedOrder($s);
    dish($s, $o, 'preparing', null)->assertOk();
    dish($s, $o, 'ready', null)->assertOk();
    dish($s, $o, 'served', 1)->assertOk();
    $this->getJson("/api/v1/t/{$s['token']}/orders/{$o['id']}/bill", ['X-Track-Token' => $o['track']])->assertOk()->assertJsonPath('bill.can_pay', false);

    dish($s, $o, 'served', null)->assertOk();
    dish($s, $o, 'preparing', null, 'Tea')->assertOk();
    dish($s, $o, 'ready', null, 'Tea')->assertOk();
    dish($s, $o, 'served', null, 'Tea')->assertOk();
    $this->getJson("/api/v1/t/{$s['token']}/orders/{$o['id']}/bill", ['X-Track-Token' => $o['track']])->assertOk()->assertJsonPath('bill.can_pay', true);
});

it('lets kitchen and waiter staff move dishes, and refuses guests and other restaurants', function () {
    $s = dinerSetup();
    $o = acceptedOrder($s);
    dish($s, $o, 'preparing', 1, 'Burger', staffOf('kitchen'))->assertOk();
    dish($s, $o, 'preparing', 1, 'Burger', staffOf('waiter'))->assertOk();

    $other = dinerSetup('Other Place');
    dish($s, $o, 'ready', 1, 'Burger', $other['h'])->assertNotFound();
    $this->patchJson("/api/v1/dashboard/orders/{$o['id']}/items/{$o['items']['Burger']}", ['to' => 'ready'])->assertUnauthorized();
    expect(DB::table('order_items')->where('id', $o['items']['Burger'])->value('ready_qty'))->toBe(0);
});
