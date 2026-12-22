<?php

namespace App\Support\Ai;

use Illuminate\Support\Facades\Http;

/** Asks the AI waiter service whether it is up. */
class AiHealth
{
    public static function answers(): bool
    {
        return Http::timeout(2)->connectTimeout(2)->get(rtrim((string) config('ai.url'), '/').'/health')->successful();
    }
}
