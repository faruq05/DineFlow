<?php

use App\Modules\Menu\DishOptions;
use Illuminate\Testing\TestResponse;

/** Sizes that set the price, up to two add-ons, one of them switched off. */
function sizedDish(array $s): int
{
    $category = test()->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Pizza'], $s['h'])->assertCreated()->json('data.id');

    return test()->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $category, 'name_en' => 'Pizza', 'price_minor' => 30000, 'allergens' => ['milk', 'gluten'],
        'options' => [
            ['id' => 'size', 'label' => 'Size', 'min' => 1, 'max' => 1, 'price_mode' => 'base', 'choices' => [
                ['id' => 'small', 'label' => 'Small', 'price_minor' => 25000],
                ['id' => 'large', 'label' => 'Large', 'price_minor' => 55000],
            ]],
            ['id' => 'top', 'label' => 'Toppings', 'min' => 0, 'max' => 2, 'choices' => [
                ['id' => 'cheese', 'label' => 'Cheese', 'price_minor' => 8000],
                ['id' => 'olive', 'label' => 'Olive', 'price_minor' => 5000],
                ['id' => 'chilli', 'label' => 'Chilli', 'price_minor' => 1000],
                ['id' => 'ham', 'label' => 'Ham', 'price_minor' => 9000, 'enabled' => false],
            ]],
        ],
    ], $s['h'])->assertCreated()->json('data.id');
}

function pizzaQuote(array $s, array $choices): TestResponse
{
    $menu = test()->getJson("/api/v1/t/{$s['token']}/menu")->json('categories');
    $id = collect($menu)->firstWhere('name', 'Pizza')['items'][0]['id'];

    return test()->postJson("/api/v1/t/{$s['token']}/quote", ['lines' => [['item_id' => $id, 'qty' => 1, 'choices' => $choices]]]);
}

it('prices a size in place of the dish price and adds toppings on top', function () {
    $s = dinerSetup();
    sizedDish($s);

    pizzaQuote($s, ['size' => ['large'], 'top' => ['cheese', 'olive']])->assertOk()->assertJsonPath('totals.subtotal', 68000);
});

it('enforces how many may be picked and refuses switched-off choices', function (array $choices) {
    $s = dinerSetup();
    sizedDish($s);

    pizzaQuote($s, $choices)->assertStatus(422);
})->with([
    'no size' => [[]],
    'two sizes' => [['size' => ['small', 'large']]],
    'too many toppings' => [['size' => ['small'], 'top' => ['cheese', 'olive', 'chilli']]],
    'switched-off topping' => [['size' => ['small'], 'top' => ['ham']]],
]);

it('shows guests only what is switched on, with the allergen names', function () {
    $s = dinerSetup();
    $dish = sizedDish($s);
    $pizza = fn () => collect($this->getJson("/api/v1/t/{$s['token']}/menu")->json('categories'))->firstWhere('name', 'Pizza')['items'][0];

    expect(array_column($pizza()['options'][1]['choices'], 'id'))->toBe(['cheese', 'olive', 'chilli'])
        ->and($pizza()['allergens'])->toBe(['Gluten', 'Milk']);

    // The restaurant stops labelling gluten, and switches the size group off.
    $this->patchJson('/api/v1/dashboard/settings', ['allergens' => [
        ['id' => 'gluten', 'name' => 'Gluten', 'enabled' => false], ['id' => 'milk', 'name' => 'Dairy', 'enabled' => true],
    ]], $s['h'])->assertOk()->assertJsonPath('data.allergens.1.name', 'Dairy');
    $options = $this->getJson('/api/v1/dashboard/menu', $s['h'])->json('data');
    $groups = collect($options)->flatMap(fn ($c) => $c['items'])->firstWhere('id', $dish)['options'];
    $groups[0]['enabled'] = false;
    $this->postJson("/api/v1/dashboard/menu/items/$dish", ['options' => $groups], $s['h'])->assertOk();

    expect($pizza()['allergens'])->toBe(['Dairy'])->and(array_column($pizza()['options'], 'id'))->toBe(['top']);
    pizzaQuote($s, [])->assertOk()->assertJsonPath('totals.subtotal', 30000);
});

it('refuses option groups that cannot work, and unknown allergens', function (array $payload) {
    $s = dinerSetup();
    $dish = sizedDish($s);

    $this->postJson("/api/v1/dashboard/menu/items/$dish", $payload, $s['h'])->assertStatus(422);
})->with([
    'max below min' => [['options' => [['id' => 'a', 'label' => 'A', 'min' => 2, 'max' => 1, 'choices' => [['id' => 'x', 'label' => 'X', 'price_minor' => 0], ['id' => 'y', 'label' => 'Y', 'price_minor' => 0]]]]]],
    'more picks than choices' => [['options' => [['id' => 'a', 'label' => 'A', 'min' => 2, 'choices' => [['id' => 'x', 'label' => 'X', 'price_minor' => 0]]]]]],
    'optional size group' => [['options' => [['id' => 'a', 'label' => 'A', 'min' => 0, 'max' => 1, 'price_mode' => 'base', 'choices' => [['id' => 'x', 'label' => 'X', 'price_minor' => 0]]]]]],
    'unknown allergen' => [['allergens' => ['kryptonite']]],
]);

it('reads groups saved before min and max existed', function () {
    $old = [['id' => 'p', 'label' => 'Patty', 'required' => true, 'choices' => [['id' => 's', 'label' => 'Single', 'price_minor' => 0]]]];

    expect(DishOptions::available($old)[0])->toMatchArray(['min' => 1, 'max' => 1, 'price_mode' => 'add', 'enabled' => true]);
});
