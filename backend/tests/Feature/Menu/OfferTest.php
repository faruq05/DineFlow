<?php

use App\Modules\Assistant\ReplyGuard;

/** A running offer, in the restaurant's local time. */
function offer(array $s, int $itemId, int $percent = 20, array $extra = []): int
{
    $now = now('Asia/Dhaka');

    return test()->postJson('/api/v1/dashboard/offers', $extra + [
        'menu_item_id' => $itemId, 'percent_off' => $percent, 'is_special' => false,
        'starts_at' => $now->copy()->subHour()->format('Y-m-d\TH:i'), 'ends_at' => $now->copy()->addHour()->format('Y-m-d\TH:i'),
    ], $s['h'])->assertCreated()->json('data.id');
}

function itemId(array $s, string $name): int
{
    return (int) collect(test()->getJson('/api/v1/dashboard/menu', $s['h'])->json('data.0.items'))->firstWhere('name_en', $name)['id'];
}

function dinerItems(array $s): array
{
    return collect(test()->getJson("/api/v1/t/{$s['token']}/menu")->assertOk()->json('categories.0.items'))->keyBy('name')->all();
}

it('charges the offer price everywhere, and only while the offer runs', function () {
    $s = dinerSetup();
    $tea = itemId($s, 'Tea');
    $id = offer($s, $tea, 20);

    // 3333 less 20% (666.6 rounds up to 667) is 2666.
    $item = dinerItems($s)['Tea'];
    expect($item['price'])->toBe(2666)->and($item['was'])->toBe(3333)->and($item['offer']['percent'])->toBe(20);
    $quote = fn () => $this->postJson("/api/v1/t/{$s['token']}/quote", ['lines' => [['item_id' => $s['tea'], 'qty' => 2]]])->assertOk()->json('totals.subtotal');
    expect($quote())->toBe(5332);

    $this->deleteJson("/api/v1/dashboard/offers/$id", [], $s['h'])->assertNoContent();
    expect($quote())->toBe(6666);

    $later = now('Asia/Dhaka')->addDay();
    offer($s, $tea, 50, ['starts_at' => $later->format('Y-m-d\TH:i'), 'ends_at' => $later->copy()->addHour()->format('Y-m-d\TH:i')]);
    expect(dinerItems($s)['Tea']['was'])->toBeNull()->and($quote())->toBe(6666);
});

it('discounts a chosen size but never an add-on', function () {
    $s = dinerSetup();
    $burger = itemId($s, 'Burger');
    $this->postJson("/api/v1/dashboard/menu/items/$burger", ['options' => [
        ['id' => 'size', 'label' => 'Size', 'price_mode' => 'base', 'min' => 1, 'max' => 1, 'enabled' => true, 'choices' => [['id' => 'big', 'label' => 'Big', 'price_minor' => 60000, 'enabled' => true]]],
        ['id' => 'extra', 'label' => 'Extra', 'price_mode' => 'add', 'min' => 0, 'max' => null, 'enabled' => true, 'choices' => [['id' => 'cheese', 'label' => 'Cheese', 'price_minor' => 5000, 'enabled' => true]]],
    ]], $s['h'])->assertOk();
    offer($s, $burger, 10);

    $line = ['item_id' => $s['burger'], 'qty' => 1, 'choices' => ['size' => ['big'], 'extra' => ['cheese']]];
    $this->postJson("/api/v1/t/{$s['token']}/quote", ['lines' => [$line]])->assertOk()->assertJsonPath('totals.subtotal', 59000);
});

it('keeps offers to their owner', function () {
    $a = dinerSetup('A');
    $b = dinerSetup('B');
    $id = offer($a, itemId($a, 'Tea'));

    $this->getJson('/api/v1/dashboard/offers', $a['h'])->assertOk()->assertJsonCount(1, 'data.offers')->assertJsonPath('data.offers.0.state', 'running');
    $this->getJson('/api/v1/dashboard/offers', $b['h'])->assertOk()->assertJsonCount(0, 'data.offers');
    $this->deleteJson("/api/v1/dashboard/offers/$id", [], $b['h'])->assertNotFound();
    $this->postJson('/api/v1/dashboard/offers', [
        'menu_item_id' => itemId($a, 'Tea'), 'percent_off' => 90, 'is_special' => false, 'starts_at' => '2026-01-01T00:00', 'ends_at' => '2030-01-01T00:00',
    ], $b['h'])->assertUnprocessable();
    expect(dinerItems($b)['Tea']['was'])->toBeNull();
});

it('saves what the owner records about a dish and shows it to guests', function () {
    $s = dinerSetup();
    $tea = itemId($s, 'Tea');
    $this->postJson("/api/v1/dashboard/menu/items/$tea", [
        'ingredients' => ['tea leaves', 'milk'], 'spice_level' => 'none', 'dietary' => ['vegetarian'], 'selling_point' => 'Brewed to order',
        'is_recommended' => true, 'popularity' => 'yes', 'allergens_checked' => true,
    ], $s['h'])->assertOk()->assertJsonPath('data.spice_level', 'none');

    expect(dinerItems($s)['Tea'])->toMatchArray([
        'ingredients' => ['tea leaves', 'milk'], 'dietary' => ['vegetarian'], 'selling_point' => 'Brewed to order',
        'recommended' => true, 'popular' => true, 'allergens_checked' => true,
    ]);
    $this->postJson("/api/v1/dashboard/menu/items/$tea", ['dietary' => ['keto']], $s['h'])->assertUnprocessable();
});

it('calls a dish popular only from real sales, once there are enough of them', function () {
    $s = dinerSetup();
    expect(dinerItems($s)['Tea']['popular'])->toBeFalse();

    $cart = guestWithCart($s); // two burgers and a tea
    $this->postJson("/api/v1/t/{$s['token']}/orders", orderBody($cart, verifyPhone($s['token'], $cart['guest'])), $cart['guest'] + ['Idempotency-Key' => 'popular-0001'])->assertCreated();
    expect(dinerItems($s)['Burger']['popular'])->toBeFalse(); // one order proves nothing

    $config = $this->getJson('/api/v1/dashboard/assistant/config', $s['h'])->assertOk()->json('published');
    $this->putJson('/api/v1/dashboard/assistant/config/draft', ['popular_min_orders' => 1, 'popular_top' => 1] + $config, $s['h'])->assertOk();
    $this->postJson('/api/v1/dashboard/assistant/config/publish', [], $s['h'])->assertOk();
    expect(dinerItems($s)['Burger']['popular'])->toBeTrue()->and(dinerItems($s)['Tea']['popular'])->toBeFalse();
});

it('lets the waiter claim only what is marked or announced', function (string $sentence, ?string $fault) {
    $dishes = [
        ['id' => 'f', 'name' => 'Fish Curry', 'name_bn' => null, 'description' => '', 'tags' => [], 'options' => [], 'allergens' => [], 'prep_minutes' => null, 'calories' => null, 'available' => true,
            'popular' => true, 'recommended' => true, 'special' => true, 'offer' => ['percent' => 20], 'spice_level' => 'hot', 'ingredients' => ['rui fish', 'mustard'], 'dietary' => ['gluten-free']],
        ['id' => 'm', 'name' => 'Mutton Roast', 'name_bn' => null, 'description' => '', 'tags' => [], 'options' => [], 'allergens' => [], 'prep_minutes' => null, 'calories' => null, 'available' => true],
    ];

    expect(ReplyGuard::fault($sentence, [32000], $dishes, [], 15, 'Free dessert with every family meal on Fridays.'))->toBe($fault);
})->with([
    ['The Fish Curry is popular.', null],
    ['The Fish Curry is our chef\'s pick.', null],
    ['The Fish Curry is today\'s special.', null],
    ['The Fish Curry has 20% off.', null],
    ['The Fish Curry is spicy.', null],
    ['The Fish Curry is made with mustard.', null],
    ['The Fish Curry is gluten-free.', null],
    ['On Fridays there is a free dessert with every family meal.', null],
    ['The Mutton Roast is popular.', 'popularity'],
    ['The Mutton Roast is our chef\'s pick.', 'recommendation'],
    ['The Mutton Roast is today\'s special.', 'promotion'],
    ['The Fish Curry has 50% off.', 'promotion'],
    ['The Fish Curry is mild.', 'quality'],
    ['The Mutton Roast is spicy.', 'quality'],
    ['The Mutton Roast is gluten-free.', 'allergen'],
    ['The Fish Curry is our best dish.', 'superlative'],
]);
