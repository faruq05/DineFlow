<?php

namespace App\Support\Ai;

use Illuminate\Support\Facades\Cache;

/** After a few failures in a row, stop calling the AI service for a short time. Operations never depend on it. */
final class CircuitBreaker
{
    private const FAILURES = 'ai:breaker:failures';

    private const OPEN_UNTIL = 'ai:breaker:open_until';

    public function isOpen(): bool
    {
        return (int) Cache::get(self::OPEN_UNTIL, 0) > time();
    }

    public function success(): void
    {
        Cache::forget(self::FAILURES);
        Cache::forget(self::OPEN_UNTIL);
    }

    public function failure(): void
    {
        $count = (int) Cache::get(self::FAILURES, 0) + 1;
        Cache::put(self::FAILURES, $count, 600);
        if ($count >= (int) config('ai.breaker.failures')) {
            Cache::put(self::OPEN_UNTIL, time() + (int) config('ai.breaker.open_seconds'), 600);
            Cache::forget(self::FAILURES);
        }
    }
}
