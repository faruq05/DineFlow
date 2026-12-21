<?php

namespace App\Modules\Platform;

use Illuminate\Encryption\Encrypter;
use RuntimeException;

/**
 * Encrypts provider secrets for storage. The key comes from PLATFORM_CREDENTIALS_KEY in the environment (never from the
 * database or git). With no key set nothing can be stored or read, and callers say so instead of storing plain text.
 */
class Vault
{
    public static function ready(): bool
    {
        return self::key() !== null;
    }

    public static function seal(string $secret): string
    {
        return self::encrypter()->encryptString($secret);
    }

    public static function open(string $payload): string
    {
        return self::encrypter()->decryptString($payload);
    }

    /** What may be shown of a secret: its last four characters, and only when it is long enough that this reveals little. */
    public static function hint(string $secret): ?string
    {
        return strlen($secret) >= 12 ? substr($secret, -4) : null;
    }

    private static function encrypter(): Encrypter
    {
        $key = self::key() ?? throw new RuntimeException('PLATFORM_CREDENTIALS_KEY is not set.');

        return new Encrypter($key, 'aes-256-cbc');
    }

    private static function key(): ?string
    {
        $raw = (string) config('dineflow.credentials_key', '');
        if ($raw === '') {
            return null;
        }
        $key = str_starts_with($raw, 'base64:') ? base64_decode(substr($raw, 7), true) : $raw;

        return is_string($key) && strlen($key) === 32 ? $key : null;
    }
}
