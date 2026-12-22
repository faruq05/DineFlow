<?php

namespace App\Modules\Assistant;

/**
 * Whether the guest's own words allow the cart to change. Code decides this, never the model. There
 * is no Confirm button: a change happens at once, or it does not happen. Adding happens unless the
 * message is a question or a no; removing or reducing needs words that ask for it.
 */
final class OrderIntent
{
    private const ASKS = '/\b(add|order|put|get me|give me|bring|i(\'ll| will| would like to)? (take|have|get)|i\'d like|i would like|i want|i need|can i (get|have)|could i (get|have)|make\b.{0,40}\b(one|two|three|four|five|\d+)|one more|another|same again|as well|too|please|pls|plz|dao|daw|den|din|diye ?din|nibo|nebo|nilam|lagbe|chai|koro|korun|ekta|ekti|duita|dui|tinta|dibe|diben|dibo)\b|যোগ কর|অর্ডার|দাও|দিন|নিব|নেব|নিবো|লাগবে|চাই|একটা|দুটো|আরেকটা/iu';

    private const HOLDS = '/\b(don\'?t|do not|not|never|without adding|should i|shall i|what|which|how|why|when|is there|do you|does|can you tell|tell me|show me|recommend|suggest|maybe|later|na thak|koro na|dio na|diben na|ekhon|pore|bolen|bolun)\b|না থাক|দিও না|দিবেন না|করো না|করবেন না|কী|কোন|কত|এখন|পরে|দরকার নেই|দরকার নাই/iu';

    private const TAKES = '/\b(remove|delete|cancel|drop|clear|empty|take\b.{0,40}\b(out|off|away)|don\'?t want|do not want|no longer|not anymore|without the|less|fewer|only|just|make\b.{0,40}\b(one|two|three|four|five|\d+)|change\b.{0,40}\bto|replace|swap|instead|reduce|lagbe na|na lagbe|chai na|bad (dao|den|din|koro)|ba(d|ad) (den|din|dao|koro|korun|dibo)|bodole|kom (kor|koren|korun|kore)|komao|koman|sorao|soran)\b|(?<![\p{L}\p{M}])(?:বাদ|সরান|সরা|কমা|কমিয়ে|কমান|লাগবে না|চাই না|বাতিল)(?![\p{L}\p{M}])/iu';

    private const KEEPS = '/\b(don\'?t|do not|never) (remove|delete|cancel|drop|take)|\b(should i|shall i|what if|how (do|can|to)|why|ekhon|pore|later)\b|সরাবেন না|বাদ দিও না|বাদ দিবেন না|এখন|পরে/iu';

    /** Asking to see the order or the bill: never adds a dish. */
    private const INFO = '/\b(dekhan|dekhao|dekhen|bill|order ta)\b/iu';

    /** The guest asks for something to be taken out or made fewer. */
    public static function isRemoval(string $message): bool
    {
        $text = trim(mb_strtolower($message));

        return preg_match(self::KEEPS, $text) !== 1
            && (Confirmation::classify($text) === 'yes' || preg_match(self::TAKES, $text) === 1);
    }

    public static function isOrder(string $message): bool
    {
        $text = trim(mb_strtolower($message));
        if ($text === '' || preg_match(self::HOLDS, $text) === 1) {
            return false;
        }

        if (preg_match(self::INFO, $text) === 1) {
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
