<?php

namespace App\Modules\QRManagement;

use App\Modules\QRManagement\Models\DiningTable;

/**
 * Table QR tokens: 32 random bytes, shown once, stored as SHA-256 only.
 * Rotating replaces the hash (old token dies). Revoking clears it.
 */
class QrTokenService
{
    /** Issues (or rotates) a token for the table and returns the raw token once. */
    public function issue(DiningTable $table): string
    {
        $raw = bin2hex(random_bytes(32));
        $table->forceFill([
            'qr_token_hash' => self::hash($raw),
            'qr_issued_at' => now(),
        ])->save();

        return $raw;
    }

    public function revoke(DiningTable $table): void
    {
        $table->forceFill(['qr_token_hash' => null, 'qr_issued_at' => null])->save();
    }

    /**
     * Resolves a public token to an active table. Runs unscoped on purpose: the token
     * itself identifies the tenant. Returns null for unknown, revoked or inactive tokens.
     */
    public function resolve(string $raw): ?DiningTable
    {
        if (! preg_match('/^[a-f0-9]{64}$/', $raw)) {
            return null;
        }

        return DiningTable::withoutGlobalScopes()
            ->where('qr_token_hash', self::hash($raw))
            ->where('is_active', true)
            ->first();
    }

    public static function hash(string $raw): string
    {
        return hash('sha256', $raw);
    }
}
