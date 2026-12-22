<?php

namespace App\Modules\Assistant;

/**
 * Which language the reply must be in, decided in code so the model cannot drift with the history.
 * en = English, bn = Bangla script, banglish = Bangla written in Latin letters.
 */
final class Language
{
    private const BANGLISH = ['ache', 'achhe', 'nai', 'nei', 'koto', 'kichu', 'kisu', 'ki', 'kono', 'konta', 'konti', 'tay', 'jabe', 'jay', 'kora', 'korben', 'koren', 'kore', 'den', 'din', 'dao', 'diben', 'deben', 'amar', 'ami', 'apnar', 'apni', 'amake', 'amader', 'apnader', 'khabo', 'khete', 'khabar', 'lagbe', 'chai', 'chaile', 'jhal', 'misti', 'mishti', 'bhalo', 'valo', 'dam', 'taka', 'ektu', 'aro', 'arekta', 'ekta', 'duita', 'tinta', 'haa', 'hae', 'ji', 'thik', 'bolun', 'bolen', 'dekhan', 'dekhao', 'hobe', 'parbo', 'parben', 'eta', 'ota', 'oita', 'ei', 'oi', 'sathe', 'theke', 'jonno', 'gorur', 'murgi', 'khashi', 'mach', 'bhat', 'ta', 'tar', 'er', 'kemon', 'kom', 'koren', 'korun', 'sorao', 'soran', 'bodole', 'bolen', 'bolun', 'ekhon', 'pore', 'dekhan', 'dekhao', 'jhal', 'dibe', 'diben', 'dibo', 'assalamu', 'alaikum', 'dhonnobad', 'salam', 'shukriya'];

    private const ENGLISH = ['the', 'is', 'are', 'do', 'does', 'you', 'have', 'i', 'my', 'me', 'what', 'which', 'can', 'could', 'would', 'please', 'add', 'it', 'that', 'this', 'with', 'for', 'and', 'or', 'a', 'an', 'of', 'to', 'in', 'how', 'much', 'something', 'want', 'like', 'prefer', 'remember', 'show', 'not', 'don', 'no', 'yes', 'any', 'some', 'your', 'about', 'thanks', 'thank'];

    public static function detect(string $message, ?string $previous = null): string
    {
        // An explicit request wins.
        if (preg_match('/\b(speak|reply|talk|say)\b.*\benglish\b|\bin english\b/i', $message)) {
            return 'en';
        }
        if (preg_match('/\b(speak|reply|talk|say)\b.*\b(bangla|bengali)\b|\bin (bangla|bengali)\b|bangla ?te bolun/i', $message)) {
            return 'bn';
        }
        if (preg_match('/[\x{0980}-\x{09FF}]/u', $message)) {
            return 'bn';
        }
        $words = preg_split('/[^a-z]+/', mb_strtolower($message), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $banglish = count(array_intersect($words, self::BANGLISH));
        $english = count(array_intersect($words, self::ENGLISH));
        if ($banglish > 0 && $banglish >= $english) {
            return 'banglish';
        }
        if ($english >= 2 || ($english === 1 && count($words) >= 3)) {
            return 'en';
        }

        // Too short to tell ("biriyani also"): keep what the guest was using.
        return $previous ?? 'en';
    }
}
