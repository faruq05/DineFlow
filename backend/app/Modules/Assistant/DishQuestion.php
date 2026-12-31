<?php

namespace App\Modules\Assistant;

/**
 * A guest asks how hot one dish is, or what is in it, and the restaurant has not recorded that.
 * The server answers with what the menu does say and what it does not, instead of leaving the model
 * to reply in a few blunt words or to guess.
 */
final class DishQuestion
{
    private const SPICE = '/\bhow (spicy|hot)\b|^\s*is\b.{0,60}\bspicy\b|\bjhal\b.{0,30}(\?|\b(koto|kemon|ki)\b)|\b(koto|kemon)\b.{0,30}\bjhal\b|ঝাল.{0,30}(\?|কত|কেমন|কি)/iu';

    private const INSIDE = '/\bwhat(\'s| is| goes)? (in|inside)\b|\bingredients?\b|\bmade (of|with|from)\b|\bki( ki)? diye\b|উপকরণ|কী দিয়ে/iu';

    private const ORDERING = '/\b(add|order|give me|get me|bring|dao|daw|din|nibo|lagbe)\b|যোগ কর|অর্ডার|দাও|দিন/iu';

    /**
     * @param  list<array<string, mixed>>  $dishes
     * @return array{text: string, item_id: string}|null
     */
    public static function answer(string $message, array $dishes, string $language): ?array
    {
        if (preg_match(self::ORDERING, $message) === 1) {
            return null;
        }
        $spice = preg_match(self::SPICE, $message) === 1;
        if (! $spice && preg_match(self::INSIDE, $message) !== 1) {
            return null;
        }
        $named = DishMentions::in($message, array_filter($dishes, fn ($d) => isset($d['name'])));
        if (count($named) !== 1) {
            return null;
        }
        $dish = $named[0];
        if (! empty($dish[$spice ? 'spice_level' : 'ingredients'])) {
            return null; // recorded: the waiter says it
        }
        $name = $language === 'bn' ? (($dish['name_bn'] ?? null) ?: $dish['name']) : $dish['name'];
        $text = Replies::get($spice ? 'no_spice_level' : 'no_ingredients', $language, $name);
        if ($spice && in_array('spicy', array_map('mb_strtolower', $dish['tags'] ?? []), true)) {
            $text .= ' '.Replies::get('tagged_spicy', $language);
        }
        $about = trim((string) ($dish['description'] ?? ''));
        // The description is the owner's English; a Bangla reply leaves it out.
        if ($about !== '' && $language !== 'bn') {
            $text .= ' '.Replies::get('menu_says', $language, rtrim($about, '.').'.');
        }

        return ['text' => $text.' '.Replies::get('ask_the_staff', $language), 'item_id' => $dish['id']];
    }
}
