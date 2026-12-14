<?php

namespace App\Modules\Assistant;

/**
 * Whether the guest's own words allow something to be put in the cart. Code decides this, never the
 * model. Adding never shows a Confirm button: it happens, or (for a question or a no) it does not.
 * Removing and reducing are still confirmed.
 */
final class OrderIntent
{
    private const ASKS = '/\b(add|order|put|get me|give me|bring|i(\'ll| will| would like to)? (take|have|get)|i\'d like|i would like|i want|i need|can i (get|have)|could i (get|have)|make\b.{0,40}\b(one|two|three|four|five|\d+)|one more|another|same again|as well|too|please|pls|plz|dao|daw|den|din|diye ?din|nibo|nebo|nilam|lagbe|chai|koro|korun)\b|যোগ কর|অর্ডার|দাও|দিন|নিব|নেব|নিবো|লাগবে|চাই/iu';

    private const HOLDS = '/\b(don\'?t|do not|not|never|without adding|should i|shall i|what|which|how|why|when|is there|do you|does|can you tell|tell me|show me|recommend|suggest|maybe|later|na thak|koro na|dio na|diben na)\b|না থাক|দিও না|দিবেন না|করো না|করবেন না|কী|কোন|কত/iu';

    public static function isOrder(string $message): bool
    {
        $text = trim(mb_strtolower($message));
        if ($text === '' || preg_match(self::HOLDS, $text) === 1) {
            return false;
        }

        return Confirmation::classify($text) === 'yes' || preg_match(self::ASKS, $text) === 1;
    }

    /** A question, a no, a "don't": nothing the model proposes is added. */
    public static function isHeld(string $message): bool
    {
        $text = trim(mb_strtolower($message));

        return $text === '' || preg_match(self::HOLDS, $text) === 1 || Confirmation::classify($text) === 'no'
            || (str_contains($text, '?') && ! self::isOrder($text));
    }
}
