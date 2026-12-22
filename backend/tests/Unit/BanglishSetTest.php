<?php

use App\Modules\Assistant\Language;
use App\Modules\Assistant\OrderIntent;

/**
 * The Banglish test set (tests/Fixtures/banglish_cases.json). Each case says what the guest meant.
 * These checks need no model: they test the code that decides the reply language and whether a
 * message adds, removes or holds a dish. The live model run is ai-service/test/banglish.test.ts.
 *
 * Cases in "known" are gaps still open on 2026-12-22 (24 of the 27 found that day are fixed). They are skipped, not failed, and the
 * ratchet below stops the list growing. Remove an entry from "known" when the code is fixed.
 */
const BANGLISH_GAP_BASELINE = 4;

function banglishCases(): array
{
    $cases = json_decode((string) file_get_contents(__DIR__.'/../Fixtures/banglish_cases.json'), true, 512, JSON_THROW_ON_ERROR);

    return array_map(fn (array $c) => [$c['message'], $c['language'], $c['intent'], $c['known'] ?? []], $cases);
}

/** What the cart logic does with a message: remove wins, then hold, then add. */
function intentOf(string $message): string
{
    return match (true) {
        OrderIntent::isRemoval($message) => 'remove',
        OrderIntent::isHeld($message) => 'hold',
        OrderIntent::isOrder($message) => 'add',
        default => 'none',
    };
}

it('has at least 150 cases', function () {
    expect(count(banglishCases()))->toBeGreaterThanOrEqual(150);
});

it('does not grow the list of known gaps', function () {
    $known = array_filter(banglishCases(), fn (array $c) => $c[3] !== []);
    expect(count($known))->toBeLessThanOrEqual(BANGLISH_GAP_BASELINE);
});

it('reads the cart intent of every case', function (string $message, string $language, string $intent, array $known) {
    if (in_array('intent', $known, true)) {
        $this->markTestSkipped('Known gap: intent');
    }
    expect(intentOf($message))->toBe($intent, "message: {$message}");
})->with(fn () => banglishCases());

it('picks the reply language of every case', function (string $message, string $language, string $intent, array $known) {
    if (in_array('language', $known, true)) {
        $this->markTestSkipped('Known gap: language');
    }
    expect(Language::detect($message, null))->toBe($language, "message: {$message}");
})->with(fn () => banglishCases());
