<?php

use App\Modules\Assistant\DishQuestion;
use App\Modules\Assistant\ReplyBuilder;

$menu = [
    ['id' => 'a', 'name' => 'Kacchi Biryani', 'name_bn' => 'কাচ্চি বিরিয়ানি', 'tags' => ['spicy'], 'description' => 'Mutton and rice cooked together'],
    ['id' => 'b', 'name' => 'Plain Naan', 'name_bn' => null, 'tags' => [], 'description' => '', 'spice_level' => 'none', 'ingredients' => ['flour']],
];

it('says in full what is and is not recorded about a dish', function () use ($menu) {
    $reply = DishQuestion::answer('How spicy is the Kacchi Biryani?', $menu, 'en');
    expect($reply['item_id'])->toBe('a')
        ->and($reply['text'])->toBe('The restaurant has not recorded how spicy Kacchi Biryani is. It is marked as spicy on the menu. The menu describes it like this: Mutton and rice cooked together. A member of staff can tell you more.');
    expect(DishQuestion::answer('What is in the Kacchi Biryani?', $menu, 'en')['text'])->toContain('has not listed the ingredients');
});

it('leaves recorded facts, orders and other questions to the waiter', function (string $message) use ($menu) {
    expect(DishQuestion::answer($message, $menu, 'en'))->toBeNull();
})->with(['How spicy is the Plain Naan?', 'add a spicy Kacchi Biryani', 'How much is the Kacchi Biryani?', 'How spicy is your food?']);

it('sends an earlier list back to the model as sentences', function () {
    expect(ReplyBuilder::flat("Try these:\n1. **Kacchi Biryani**\n- Plain Naan"))->toBe('Try these: Kacchi Biryani Plain Naan');
});
