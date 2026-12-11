<?php

use App\Support\Money\Money;

it('adds and multiplies in minor units', function () {
    $m = Money::of(12050, 'BDT')->multiply(3)->add(Money::of(50, 'BDT'));
    expect($m->amount)->toBe(36200)->and($m->currency)->toBe('BDT');
});

it('rounds percentages half up', function () {
    expect(Money::of(1005, 'BDT')->percent(1500)->amount)->toBe(151) // 150.75 -> 151
        ->and(Money::of(1000, 'BDT')->percent(750)->amount)->toBe(75);
});

it('rejects currency mismatch and bad codes', function () {
    expect(fn () => Money::of(1, 'BDT')->add(Money::of(1, 'USD')))->toThrow(InvalidArgumentException::class)
        ->and(fn () => Money::of(1, 'bdt'))->toThrow(InvalidArgumentException::class);
});
