<?php

namespace App\Modules\Assistant;

/** Typo and Banglish tolerant dish search. It never picks between equally good guesses: it says so. */
final class MenuSearch
{
    private const FILLER = ['do', 'you', 'have', 'any', 'the', 'a', 'an', 'some', 'please', 'me', 'i', 'want', 'with', 'of', 'and', 'or', 'something', 'dish', 'dishes', 'food', 'item', 'items', 'ache', 'ki', 'koto', 'dam', 'kichu', 'ta', 'ti', 'tay', 'den', 'din', 'chai', 'khabo', 'also', 'one', 'add'];

    private const ALIASES = ['murgi' => 'chicken', 'gorur' => 'beef', 'goru' => 'beef', 'khashi' => 'mutton', 'mach' => 'fish', 'maach' => 'fish', 'chingri' => 'prawn', 'bhat' => 'rice', 'misti' => 'dessert', 'mishti' => 'dessert', 'jhal' => 'spicy', 'thanda' => 'drinks', 'sobji' => 'vegetarian', 'niramish' => 'vegetarian', 'veg' => 'vegetarian', 'cha' => 'tea', 'মুরগি' => 'chicken', 'গরু' => 'beef', 'খাসি' => 'mutton', 'মাছ' => 'fish', 'ভাত' => 'rice', 'মিষ্টি' => 'dessert', 'ঝাল' => 'spicy', 'নিরামিষ' => 'vegetarian'];

    /** @return list<string> */
    public static function words(string $text): array
    {
        $all = preg_split('/[^\p{L}\p{M}\p{N}]+/u', mb_strtolower($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];

        return array_map(fn ($w) => self::ALIASES[$w] ?? $w, $all);
    }

    /**
     * @param  list<array<string, mixed>>  $dishes
     * @return array{hits: list<array<string, mixed>>, match: 'all'|'exact'|'fuzzy'|'none', ambiguous: bool}
     */
    public static function search(array $dishes, string $query): array
    {
        $terms = array_values(array_diff(self::words($query), self::FILLER));
        if ($terms === []) {
            return ['hits' => $dishes, 'match' => 'all', 'ambiguous' => false];
        }
        $scored = [];
        foreach ($dishes as $d) {
            $name = self::words($d['name'].' '.($d['name_bn'] ?? ''));
            $rest = self::words($d['category'].' '.$d['description'].' '.implode(' ', $d['tags']));
            $score = 0;
            $fuzzy = false;
            foreach ($terms as $term) {
                if (in_array($term, $name, true)) {
                    $score += 10;
                } elseif (in_array($term, $rest, true)) {
                    $score += 3;
                } elseif (self::close($term, $name)) {
                    $score += 7;
                    $fuzzy = true;
                } elseif (self::close($term, $rest)) {
                    $score += 2;
                    $fuzzy = true;
                }
            }
            if ($score > 0) {
                $scored[] = [$score, $fuzzy, $d];
            }
        }
        if ($scored === []) {
            return ['hits' => [], 'match' => 'none', 'ambiguous' => false];
        }
        usort($scored, fn ($a, $b) => $b[0] <=> $a[0]);
        $best = array_filter($scored, fn ($s) => $s[0] === $scored[0][0]);
        $fuzzy = $scored[0][1];

        return [
            'hits' => array_map(fn ($s) => $s[2], $scored),
            'match' => $fuzzy ? 'fuzzy' : 'exact',
            'ambiguous' => $fuzzy && count($best) > 1,
        ];
    }

    /**
     * True when the guest named a dish only by words other dishes share ("add biryani"), so
     * choosing one of them would be a guess.
     *
     * @param  list<array<string, mixed>>  $dishes
     * @param  array<string, mixed>  $chosen
     */
    public static function namesSeveral(array $dishes, array $chosen, string $message): bool
    {
        $said = self::words($message);
        $mine = array_values(array_intersect(self::words($chosen['name']), $said));
        if ($mine === [] || array_diff(self::words($chosen['name']), $said) === []) {
            return false;
        }
        foreach ($dishes as $d) {
            if ($d['id'] !== $chosen['id'] && $d['available'] && array_diff($mine, self::words($d['name'])) === []) {
                return true;
            }
        }

        return false;
    }

    /** @param list<string> $words */
    private static function close(string $term, array $words): bool
    {
        $length = mb_strlen($term);
        if ($length < 4) {
            return false;
        }
        $allowed = $length >= 7 ? 2 : 1;
        foreach ($words as $word) {
            if (abs(mb_strlen($word) - $length) <= $allowed && levenshtein($term, $word) <= $allowed) {
                return true;
            }
        }

        return false;
    }
}
