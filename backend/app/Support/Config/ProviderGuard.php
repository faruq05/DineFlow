<?php

namespace App\Support\Config;

use RuntimeException;

/** Mock providers are first-class in dev and refused in production (CLAUDE.md rule 14). */
final class ProviderGuard
{
    /** @param array<string, string> $drivers e.g. ['sms' => 'mock', 'payment' => 'mock'] */
    public static function assertNoMockInProduction(string $environment, array $drivers): void
    {
        if ($environment !== 'production') {
            return;
        }

        $mocks = array_keys(array_filter($drivers, fn ($driver) => $driver === 'mock'));
        if ($mocks !== []) {
            throw new RuntimeException('Mock providers are not allowed in production: '.implode(', ', $mocks).'.');
        }
    }
}
