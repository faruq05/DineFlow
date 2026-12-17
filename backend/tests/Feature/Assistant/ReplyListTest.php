<?php

use App\Modules\Assistant\ReplyBuilder;

it('names dishes instead of listing their details when a model answers with bullets', function () {
    $builder = new ReplyBuilder(
        fn () => ['done' => [], 'waiting' => null, 'ask' => []],
        fn () => [],
        [],
        'en',
        20,
    );
    $builder->push("- Chicken Wings – six wings tossed in a house chilli glaze.\n- Beef Samosa – three flaky samosas with tamarind chutney.\n");
    $text = $builder->finish()['text'];

    expect($text)->toContain('You might like: Chicken Wings.')->toContain('Beef Samosa.')->not->toContain('tamarind');
});
