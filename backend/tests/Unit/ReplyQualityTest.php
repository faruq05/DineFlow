<?php

use App\Modules\Assistant\Replies;
use App\Modules\Assistant\ReplyBuilder;
use App\Modules\Assistant\ReplyGuard;
use App\Modules\Assistant\SpiceQuestion;

it('only talks about offers or popularity when the guest asked about them', function () {
    expect(ReplyGuard::fallback('promotion', 'en', 'what comes with the burger?'))->toBe(Replies::get('empty', 'en'))
        ->and(ReplyGuard::fallback('promotion', 'en', 'any offer today?'))->toBe(Replies::get('no_offers', 'en'))
        ->and(ReplyGuard::fallback('popularity', 'en', 'is the tea hot?'))->toBe(Replies::get('empty', 'en'))
        ->and(ReplyGuard::fallback('popularity', 'banglish', 'konta popular?'))->toBe(Replies::get('no_popularity', 'banglish'))
        // Safety and cart lines are said whatever was asked.
        ->and(ReplyGuard::fallback('allergen', 'en', 'what is good?'))->toBe(Replies::get('ask_staff', 'en'))
        ->and(ReplyGuard::fallback('cart_claim', 'en', 'what is good?'))->toBe(Replies::get('not_changed', 'en'));
});

it('asks how hot only when the guest did not name a dish', function () {
    $dishes = [['id' => 'k', 'name' => 'Kacchi Biryani']];
    expect(SpiceQuestion::needed('I want something spicy', $dishes, []))->toBeTrue()
        ->and(SpiceQuestion::needed('how spicy is the Kacchi Biryani?', $dishes, []))->toBeFalse();
});

it('drops a list marker so it is not copied into later replies', function () {
    expect(ReplyBuilder::plain('- Kacchi Biryani'))->toBe('Kacchi Biryani')
        ->and(ReplyBuilder::plain('• Borhani.'))->toBe('Borhani.')
        ->and(ReplyBuilder::plain('Low-fat yogurt.'))->toBe('Low-fat yogurt.');
});
