<?php

namespace App\Modules\Assistant;

/**
 * Last check on the model's words. Removes sentences that claim a cart change (the model cannot make
 * one), popularity or sales claims (no such data exists) and prices that are not on the menu.
 */
final class ReplyGuard
{
    private const CART_CLAIM = '/\b(i(\'ve| have)? (added|removed|updated|changed|placed)|(has|have) been (added|removed|updated|placed)|added (it |them |that |this )?to your (cart|order)|add kore (diyechi|dilam|diyechhi)|cart[- ]e add (kora )?hoyeche)\b|যোগ করেছি|যোগ করা হয়েছে|যোগ করে দিয়েছি|সরিয়ে দিয়েছি/iu';

    private const POPULARITY = '/\b(popular|popularity|best[- ]?sellers?|best[- ]selling|most ordered|top[- ]rated|famous|everyone loves|guests love|customer favou?rites?|jonopriyo|jonoprio)\b|জনপ্রিয়|সবচেয়ে বেশি বিক্রি/iu';

    private const NEGATION = '/\b(no|not|don\'t|do not|cannot|can\'t|without|nei|nai|janina|jani na)\b|নেই|জানি না/iu';

    /**
     * @param  list<int>  $knownAmounts  every price the reply may mention, in minor units
     * @return array{text: string, removed: list<string>}
     */
    public static function check(string $text, array $knownAmounts, string $language): array
    {
        $removed = [];
        $kept = [];
        foreach (preg_split('/(?<=[.!?।])\s+|\n+/u', trim($text), -1, PREG_SPLIT_NO_EMPTY) ?: [] as $sentence) {
            $why = match (true) {
                preg_match(self::CART_CLAIM, $sentence) === 1 => 'cart_claim',
                preg_match(self::POPULARITY, $sentence) === 1 && preg_match(self::NEGATION, $sentence) !== 1 => 'popularity',
                self::unknownPrice($sentence, $knownAmounts) => 'price',
                default => null,
            };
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
            $clean = Replies::get(match ($removed[0]) {
                'cart_claim' => 'not_changed', 'popularity' => 'no_popularity', default => 'empty',
            }, $language);
        }

        return ['text' => $clean, 'removed' => array_values(array_unique($removed))];
    }

    /** @param list<int> $known */
    private static function unknownPrice(string $sentence, array $known): bool
    {
        $s = strtr($sentence, ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9']);
        preg_match_all('/(?:BDT|৳|Tk\.?)\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:টাকা|taka\b|tk\b|BDT\b)/iu', $s, $found, PREG_SET_ORDER);
        foreach ($found as $match) {
            $amount = (int) round((float) str_replace(',', '', $match[1] !== '' ? $match[1] : $match[2]) * 100);
            if (! in_array($amount, $known, true)) {
                return true;
            }
        }

        return false;
    }
}
