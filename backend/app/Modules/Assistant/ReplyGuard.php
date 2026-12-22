<?php

namespace App\Modules\Assistant;

/**
 * Last check on the model's words, one sentence at a time (so it also works while a reply streams).
 * A sentence stays only when the restaurant's own data supports every claim in it. Missing data means
 * the claim is dropped; a sentence that contradicts the data is dropped too.
 */
final class ReplyGuard
{
    private const CART_CLAIM = '/\b(i(\'ve| have)? (added|removed|updated|changed|placed)|(has|have) been (added|removed|updated|placed)|added (it |them |that |this |one |two )?to (your|the) (cart|order)|(is|are) (now )?in your (cart|order)|added(?=\s*[.!]*$)|add kore (diyechi|dilam|diyechhi)|cart[- ]e add (kora )?hoyeche)\b|যোগ করেছি|যোগ করা হয়েছে|যোগ করে দিয়েছি|সরিয়ে দিয়েছি/iu';

    private const CART_OFFER = '/\b(would you like|shall i|should i|do you want|want me to)\b.*\b(add|cart)\b|(add|cart)\b.*\b(would you like|korbo|kore dibo)\b|যোগ করব/iu';

    private const POPULARITY = '/\b(popular|popularity|best[- ]?sellers?|best[- ]selling|most (ordered|loved|popular)|top[- ](rated|selling)|famous|everyone loves|guests love|crowd[- ]favou?rite|customer favou?rites?|jonopriyo|jonoprio)\b|জনপ্রিয়|সবচেয়ে বেশি বিক্রি/iu';

    private const PROMOTION = '/\b(today\'?s special|chef\'?s special|special (today|offer|price|deal)|on offer|offers?|discount(ed)?|\d+\s*% off|best (deal|value)|great (deal|value)|value for money|free of charge|for free|save (bdt|tk|৳|money))\b|ছাড়|অফার|আজকের স্পেশাল|ফ্রি/iu';

    private const SUPERLATIVE = '/\b(the best|our best|best in|finest|number one|no\.? ?1|healthiest|freshest|tastiest|most delicious|unbeatable|sera)\b|সেরা|সবচেয়ে (ভালো|সুস্বাদু|স্বাস্থ্যকর)/iu';

    private const CHEF_PICK = '/\b(chef\'?s (pick|choice|recommendation)|(chef|restaurant) recommends)\b|শেফের পছন্দ/iu';

    private const QUICK = '/\b(quick(ly)?|fast|in no time|right away|ready soon|taratari)\b|দ্রুত|তাড়াতাড়ি/iu';

    private const ALLERGEN_PROMISE = '/\b(safe (for|to eat)|allerg(y|en)[- ](safe|free)|(nut|peanut|dairy|egg|gluten|soy|shellfish|fish|milk)[- ]free|free (of|from) (nuts?|peanuts?|dairy|eggs?|gluten|soy|shellfish|milk)|(does not|doesn\'t|do not|don\'t) contain|contains no|no (nuts?|peanuts?|dairy|eggs?|shellfish) in)\b/iu';

    private const UNAVAILABLE = '/\b(unavailable|not available|sold out|out of stock|off the menu)\b|শেষ হয়ে গেছে|পাওয়া যাচ্ছে না/iu';

    private const NEGATION = '/\b(no|not|don\'t|do not|doesn\'t|does not|cannot|can\'t|without|instead|nei|nai|janina|jani na|noy)\b|নেই|নয়|না\b|জানি না/iu';

    /** A claim word => the words in the restaurant's own description or tags that back it up. */
    private const QUALITIES = [
        '/\b(healthy|nutritious|swasthokor)\b|স্বাস্থ্যকর/iu' => ['healthy', 'nutritious', 'স্বাস্থ্যকর'],
        '/\b(light|halka)\b|হালকা/iu' => ['light', 'halka', 'হালকা'],
        '/\b(fresh(ly)?|taja)\b|তাজা/iu' => ['fresh', 'taja', 'তাজা'],
        '/\b(home[- ]?made)\b|ঘরে তৈরি/iu' => ['homemade', 'home-made', 'ঘরে তৈরি'],
        '/\b(organic)\b|অর্গানিক/iu' => ['organic', 'অর্গানিক'],
        '/\b(low[- ](fat|calorie|sugar|carb))\b/iu' => ['low fat', 'low-fat', 'low calorie', 'low-calorie', 'low sugar', 'low-sugar', 'low carb', 'low-carb'],
        '/\b(spicy|jhal)\b|ঝাল/iu' => ['spicy', 'spice', 'chilli', 'chili', 'pepper', 'jhal', 'ঝাল'],
    ];

    private const DIETS = ['/\bvegan\b|ভেগান/iu' => ['vegan'], '/\b(vegetarian|veggie|niramish)\b|নিরামিষ/iu' => ['vegetarian', 'veg', 'vegan'], '/\bhalal\b|হালাল/iu' => ['halal'], '/\bgluten[- ]free\b/iu' => ['gluten-free', 'gluten free']];

    private const MEATS = ['beef' => '/\b(beef|goru|gorur)\b|গরু/iu', 'mutton' => '/\b(mutton|lamb|goat|khashi)\b|খাসি/iu', 'chicken' => '/\b(chicken|murgi)\b|মুরগি|চিকেন/iu', 'pork' => '/\b(pork|bacon|ham)\b/iu', 'prawn' => '/\b(prawns?|shrimps?|chingri)\b|চিংড়ি/iu'];

    private const DIGITS = ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9'];

    /**
     * @param  list<int>  $knownAmounts  every price the reply may mention, in minor units
     * @param  list<array<string, mixed>>  $dishes
     * @return array{text: string, removed: list<string>}
     */
    public static function check(string $text, array $knownAmounts, string $language, array $dishes = [], int $quickMinutes = 15, string $announcements = ''): array
    {
        $kept = [];
        $removed = [];
        $said = DishMentions::in($text, $dishes);
        foreach (self::sentences($text) as $sentence) {
            $why = self::fault($sentence, $knownAmounts, $dishes, $said, $quickMinutes, $announcements);
            if ($why === null) {
                $kept[] = $sentence;
            } else {
                $removed[] = $why;
            }
        }
        if ($removed === []) {
            return ['text' => trim($text), 'removed' => []];
        }
        $clean = implode(' ', $kept);
        if ($clean === '') {
            $clean = self::fallback($removed[0], $language);
        }

        return ['text' => $clean, 'removed' => array_values(array_unique($removed))];
    }

    /**
     * What to say when nothing of a reply survives. A line about offers or popularity only answers a
     * guest who asked about them; otherwise it would answer a question nobody asked.
     */
    public static function fallback(string $why, string $language, ?string $message = null): string
    {
        $topic = match ($why) {
            'promotion' => '/special|offer|discount|deal|অফার|ছাড়|স্পেশাল|বিশেষ/iu',
            'popularity' => '/popular|best[- ]?sell|famous|jonopri|জনপ্রিয়|বেশি বিক্রি/iu',
            default => null,
        };
        if ($message !== null && $topic !== null && preg_match($topic, $message) !== 1) {
            $why = 'other';
        }

        return Replies::get(match ($why) {
            'cart_claim' => 'not_changed', 'popularity' => 'no_popularity', 'allergen' => 'ask_staff', 'promotion' => 'no_offers', 'recommendation' => 'not_recorded',
            'prep_time', 'quality', 'dietary', 'nutrition', 'ingredient' => 'not_recorded', default => 'empty',
        }, $language);
    }

    /** @return list<string> */
    public static function sentences(string $text): array
    {
        return preg_split('/(?<=[.!?।])\s+|\n+/u', trim($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];
    }

    /**
     * Why this sentence may not be shown, or null.
     *
     * @param  list<int>  $known
     * @param  list<array<string, mixed>>  $dishes
     * @param  list<array<string, mixed>>  $context  dishes the whole reply names, used when the sentence names none
     */
    public static function fault(string $sentence, array $known, array $dishes, array $context = [], int $quickMinutes = 15, string $announcements = ''): ?string
    {
        if (preg_match(self::CART_CLAIM, $sentence) === 1) {
            return 'cart_claim';
        }
        if (preg_match(self::CART_OFFER, $sentence) === 1) {
            return 'cart_offer';
        }
        $plain = strtr(DishMentions::without($sentence, $dishes), self::DIGITS);
        if (self::unknownPrice($plain, $known)) {
            return 'price';
        }
        $named = DishMentions::in($sentence, $dishes) ?: $context;
        $every = fn (callable $test) => $named !== [] && count(array_filter($named, $test)) === count($named);
        // "Gluten-free" may be said of dishes the restaurant marked so; "safe" never.
        $promise = preg_replace_callback('/\b(gluten|dairy|nut)[- ]free\b/iu', fn ($m) => $every(fn ($d) => in_array(mb_strtolower($m[1]).'-free', $d['dietary'] ?? [], true)) ? ' ' : $m[0], $plain);
        if (preg_match(self::ALLERGEN_PROMISE, (string) $promise) === 1 && preg_match('/\b(ask|staff|cannot|can\'t|not sure)\b/iu', $plain) !== 1) {
            return 'allergen';
        }
        $here = DishMentions::in($sentence, $dishes);
        if ($here !== [] && preg_match(self::UNAVAILABLE, $plain) === 1 && array_filter($here, fn ($d) => ($d['available'] ?? true) === false) === []) {
            return 'availability';
        }
        // "We do not have that information" is honest, not a claim.
        $denies = preg_match(self::NEGATION, $plain) === 1;
        if (! $denies) {
            if (preg_match(self::POPULARITY, $plain) === 1 && ! $every(fn ($d) => $d['popular'] ?? false)) {
                return 'popularity';
            }
            if (preg_match(self::PROMOTION, $plain) === 1 && ! self::offered($plain, $named, $announcements)) {
                return 'promotion';
            }
            if (preg_match(self::CHEF_PICK, $plain) === 1 && ! $every(fn ($d) => $d['recommended'] ?? false)) {
                return 'recommendation';
            }
            if (preg_match(self::SUPERLATIVE, $plain) === 1) {
                return 'superlative';
            }
        }
        // A question asks; it claims nothing about a dish.
        if ($denies || str_ends_with(rtrim($sentence), '?')) {
            return null;
        }

        return self::dishFault($sentence, $plain, $named, $quickMinutes);
    }

    /**
     * A special, offer or deal is true when the restaurant announced it, or every dish spoken of has
     * it: an offer running now, or marked as today's special.
     *
     * @param  list<array<string, mixed>>  $named
     */
    private static function offered(string $plain, array $named, string $announcements): bool
    {
        $words = array_filter(MenuSearch::words($plain), fn ($w) => mb_strlen($w) > 3);
        if ($announcements !== '' && $words !== [] && count(array_intersect($words, MenuSearch::words($announcements))) >= 0.6 * count($words)) {
            return true;
        }
        if ($named === [] || preg_match('/\b(for free|free of charge)\b|ফ্রি/iu', $plain) === 1) {
            return false;
        }
        $special = preg_match('/special|স্পেশাল/iu', $plain) === 1;
        $deal = preg_match('/offers?\b|discount|% off|deal|value|save |ছাড়|অফার/iu', $plain) === 1;
        foreach ($named as $d) {
            if (($special && ! ($d['special'] ?? false)) || ($deal && empty($d['offer']))) {
                return false;
            }
        }
        preg_match_all('/(\d{1,2})\s*%/', $plain, $said);
        $real = array_map(fn ($d) => $d['offer']['percent'] ?? 0, $named);

        return array_diff(array_map('intval', $said[1]), $real) === [];
    }

    /** @param list<array<string, mixed>> $named */
    private static function dishFault(string $sentence, string $plain, array $named, int $quickMinutes): ?string
    {
        foreach (DishMentions::in($sentence, $named) as $d) {
            if (($d['available'] ?? true) === false) {
                return 'unavailable';
            }
        }
        $words = fn (array $d) => mb_strtolower(implode(' ', [$d['name'], $d['name_bn'] ?? '', $d['description'] ?? '', $d['selling_point'] ?? '', implode(' ', $d['ingredients'] ?? []), implode(' ', $d['tags'] ?? []), self::optionWords($d)]));
        $every = fn (callable $test) => $named !== [] && count(array_filter($named, $test)) === count($named);
        $some = fn (callable $test) => array_filter($named, $test) !== [];

        if (preg_match('/(\d{1,3})\s*(?:-\s*\d{1,3}\s*)?(?:minutes?|mins?\b|মিনিট)/iu', $plain, $m) === 1 && ! $some(fn ($d) => (int) ($d['prep_minutes'] ?? 0) === (int) $m[1])) {
            return 'prep_time';
        }
        if (preg_match(self::QUICK, $plain) === 1 && ! $every(fn ($d) => isset($d['prep_minutes']) && $d['prep_minutes'] <= $quickMinutes)) {
            return 'prep_time';
        }
        if (preg_match('/(\d{2,4})\s*(?:k?cal(?:ories?)?\b|ক্যালরি)/iu', $plain, $m) === 1 && ! $some(fn ($d) => (int) ($d['calories'] ?? 0) === (int) $m[1])) {
            return 'nutrition';
        }
        foreach (self::DIETS as $pattern => $tags) {
            if (preg_match($pattern, $plain) === 1 && ! $every(fn ($d) => array_intersect($tags, array_map('mb_strtolower', [...($d['tags'] ?? []), ...($d['dietary'] ?? [])])) !== [])) {
                return 'dietary';
            }
        }
        if (preg_match('/\bmild\b|কম ঝাল/iu', $plain) === 1 && ! $every(fn ($d) => isset($d['spice_level']) ? in_array($d['spice_level'], ['none', 'mild'], true) : str_contains($words($d), 'mild'))) {
            return 'quality';
        }
        foreach (self::QUALITIES as $pattern => $support) {
            if (preg_match($pattern, $plain) === 1 && ! $every(function ($d) use ($words, $support) {
                // A recorded spice level settles "spicy".
                if (in_array('spicy', $support, true) && isset($d['spice_level'])) {
                    return in_array($d['spice_level'], ['medium', 'hot'], true);
                }
                $text = $words($d);

                return array_filter($support, fn ($w) => str_contains($text, $w)) !== [];
            })) {
                return 'quality';
            }
        }
        if (preg_match('/\bcontains?\b|আছে/iu', $plain) === 1) {
            foreach (['nut', 'peanut', 'dairy', 'milk', 'egg', 'gluten', 'soy', 'shellfish', 'sesame'] as $allergen) {
                if (preg_match('/\bcontains?\b[^.]*\b'.$allergen.'s?\b/iu', $plain) === 1
                    && ! $some(fn ($d) => str_contains(mb_strtolower(implode(' ', $d['allergens'] ?? [])), $allergen))) {
                    return 'allergen';
                }
            }
        }
        // Meat is only checked when the sentence is about one dish.
        $here = DishMentions::in($sentence, $named);
        if (count($here) === 1) {
            foreach (self::MEATS as $pattern) {
                if (preg_match($pattern, $plain) === 1 && preg_match($pattern, $words($here[0])) !== 1) {
                    return 'ingredient';
                }
            }
        }

        return null;
    }

    private static function optionWords(array $d): string
    {
        $out = [];
        foreach ($d['options'] ?? [] as $option) {
            $out[] = $option['label'] ?? '';
            foreach ($option['choices'] ?? [] as $choice) {
                $out[] = $choice['label'] ?? '';
            }
        }

        return implode(' ', $out);
    }

    /** @param list<int> $known */
    private static function unknownPrice(string $sentence, array $known): bool
    {
        preg_match_all('/(?:BDT|৳|Tk\.?)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:টাকা|taka\b|tk\b|BDT\b)/iu', $sentence, $found, PREG_SET_ORDER);
        foreach ($found as $match) {
            $amount = (int) round((float) str_replace(',', '', $match[1] !== '' ? $match[1] : $match[2]) * 100);
            if (! in_array($amount, $known, true)) {
                return true;
            }
        }

        return false;
    }
}
