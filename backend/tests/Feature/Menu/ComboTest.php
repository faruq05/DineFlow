<?php

use App\Modules\Ordering\Models\TableSession;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

beforeEach(function () {
    config(['ai.enabled' => true, 'ai.secret' => str_repeat('s', 40), 'ai.url' => 'http://ai.test']);
    Cache::flush();
});

function combo(array $s, array $parts, int $price = 40000): int
{
    $category = test()->getJson('/api/v1/dashboard/menu', $s['h'])->json('data.0.id');

    return test()->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $category, 'name_en' => 'Meal Deal', 'price_minor' => $price, 'combo_items' => $parts,
    ], $s['h'])->assertCreated()->json('data.id');
}

it('sells a combo at its own price, lists what is in it, and stops when a dish runs out', function () {
    $s = dinerSetup();
    $tea = itemId($s, 'Tea');
    combo($s, [['item_id' => $tea, 'qty' => 2]]);

    $meal = dinerItems($s)['Meal Deal'];
    expect($meal['price'])->toBe(40000)->and($meal['includes'][0])->toMatchArray(['name' => 'Tea', 'qty' => 2])->and($meal['available'])->toBeTrue();
    $line = ['lines' => [['item_id' => $meal['id'], 'qty' => 1]]];
    $this->postJson("/api/v1/t/{$s['token']}/quote", $line)->assertOk()->assertJsonPath('totals.subtotal', 40000);

    $this->postJson("/api/v1/dashboard/menu/items/$tea", ['is_available' => false], $s['h'])->assertOk();
    expect(dinerItems($s)['Meal Deal']['available'])->toBeFalse();
    $this->postJson("/api/v1/t/{$s['token']}/quote", $line)->assertUnprocessable();
});

it('builds a combo only from the restaurant\'s own single dishes', function () {
    $a = dinerSetup('A');
    $b = dinerSetup('B');
    $first = combo($a, [['item_id' => itemId($a, 'Tea'), 'qty' => 1]]);
    $category = $this->getJson('/api/v1/dashboard/menu', $a['h'])->json('data.0.id');
    $make = fn (array $parts) => $this->postJson('/api/v1/dashboard/menu/items', ['menu_category_id' => $category, 'name_en' => 'X', 'price_minor' => 100, 'combo_items' => $parts], $a['h']);

    $make([['item_id' => itemId($b, 'Tea'), 'qty' => 1]])->assertUnprocessable(); // another restaurant's dish
    $make([['item_id' => $first, 'qty' => 1]])->assertUnprocessable();            // a combo inside a combo
});

it('flags a dish with no allergen information until it is marked or checked', function () {
    $s = dinerSetup();
    $tea = itemId($s, 'Tea');
    combo($s, [['item_id' => $tea, 'qty' => 1]]);
    expect(dinerItems($s)['Tea']['allergens_missing'])->toBeTrue()->and(dinerItems($s)['Meal Deal']['allergens_missing'])->toBeTrue();

    $this->postJson("/api/v1/dashboard/menu/items/$tea", ['allergens_checked' => true], $s['h'])->assertOk()->assertJsonPath('data.allergens_missing', false);
    expect(dinerItems($s)['Meal Deal']['allergens_missing'])->toBeFalse();
});

it('keeps the bill a table was settled with', function () {
    $s = dinerSetup();
    $cart = guestWithCart($s);
    $this->postJson("/api/v1/t/{$s['token']}/orders", orderBody($cart, verifyPhone($s['token'], $cart['guest'])), $cart['guest'] + ['Idempotency-Key' => 'snapshot-0001'])->assertCreated();
    DB::table('orders')->update(['status' => 'Served']);
    $session = TableSession::query()->withoutGlobalScopes()->latest('id')->first();
    $this->postJson("/api/v1/dashboard/bills/{$session->public_id}/settle", ['method' => 'cash'], $s['h'] + ['Idempotency-Key' => 'snapshot-settle'])->assertOk();

    $bill = json_decode((string) DB::table('table_sessions')->where('id', $session->id)->value('bill_snapshot'), true);
    expect($bill['lines'])->toHaveCount(2)->and($bill['totals']['total'])->toBeGreaterThan(0)->and($bill['payment']['method'])->toBe('cash');
    $this->getJson('/api/v1/dashboard/payments', $s['h'])->assertOk()->assertJsonPath('data.0.bill.totals.total', $bill['totals']['total']);
});

it('adds a kitchen note from the chat, and says the kitchen cannot promise it', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiAdds([['action' => 'add', 'item_id' => $s['tea'], 'qty' => 1, 'note' => 'no sugar']]);

    $reply = $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'a tea with no sugar'], $guest)->assertOk();

    expect($reply->json('message.text'))->toContain('no sugar')->toContain('cannot promise')
        ->and(DB::table('table_cart_lines')->value('note'))->toBe('no sugar');
});
