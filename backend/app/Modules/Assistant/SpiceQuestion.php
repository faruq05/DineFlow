<?php

namespace App\Modules\Assistant;

/**
 * A guest asks for something spicy, but the restaurant has recorded no spice level for any dish.
 * The waiter must not guess, so it says so and asks how hot the guest likes it, without listing dishes.
 */
final class SpiceQuestion
{
    private const ASKS = '/\b(spicy|spicier|spice|jhal)\b|ঝাল/iu';

    // "hot" is ambiguous ("hot chocolate"), so only a heat request counts.
    private const HOT = '/\bhot\b(?!\s+(drinks?|tea|coffee|chocolate|water|soup|milk))/iu';

    /** @param  list<array<string, mixed>>  $dishes */
    public static function needed(string $message, array $dishes, array $memory): bool
    {
        if (($memory['spice'] ?? null) !== null) {
            return false; // the guest has already said how hot they like it
        }
        if (preg_match(self::ASKS, $message) !== 1 && preg_match(self::HOT, $message) !== 1) {
            return false;
        }
        if (DishMentions::in($message, array_filter($dishes, fn ($d) => isset($d['name']))) !== []) {
            return false; // about one dish: the waiter says what is recorded for it
        }
        foreach ($dishes as $dish) {
            if (! empty($dish['spice_level'])) {
                return false; // the menu records heat, so the waiter picks by it
            }
        }

        return true;
    }
}
