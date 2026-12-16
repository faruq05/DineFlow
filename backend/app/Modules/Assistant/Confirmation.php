<?php

namespace App\Modules\Assistant;

/**
 * Reads a typed yes or no to a proposed cart change. Only these exact phrases count, so a sentence
 * that merely contains "ok" never changes the cart.
 */
final class Confirmation
{
    private const YES = ['yes', 'yes please', 'yeah', 'yep', 'ok', 'okay', 'ok then', 'okay then', 'yes then', 'confirm', 'confirmed', 'sure', 'yes add it', 'yes add them', 'haa', 'ha', 'hae', 'han', 'ji', 'jee', 'thik ache', 'thik achhe', 'haa den', 'ji den', 'হ্যাঁ', 'হ্যা', 'হাঁ', 'জি', 'জ্বি', 'ঠিক আছে', 'হ্যাঁ দিন'];

    private const NO = ['no', 'no thanks', 'nope', 'cancel', 'dont', 'do not', 'na', 'nah', 'thak', 'lagbe na', 'na lagbe na', 'না', 'থাক', 'লাগবে না', 'বাতিল'];

    public static function classify(string $message): ?string
    {
        $text = mb_strtolower(trim($message));
        $text = preg_replace("/['’]/u", '', $text) ?? $text;
        $text = trim(preg_replace('/[\s.,!।?]+/u', ' ', $text) ?? $text);

        return match (true) {
            in_array($text, self::YES, true) => 'yes',
            in_array($text, self::NO, true) => 'no',
            default => null,
        };
    }
}
