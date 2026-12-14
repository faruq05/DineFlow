<?php

namespace App\Modules\Ordering\Guests;

use App\Modules\QRManagement\Models\DiningTable;

/**
 * Issues and checks guest tokens. The token is 32 random bytes (64 hex) returned once to
 * the browser; only its SHA-256 is stored. A token works only at the table it was issued for.
 */
final class GuestTokens
{
    /** @return array{guest: TableGuest, token: string} */
    public function issue(DiningTable $table): array
    {
        $token = bin2hex(random_bytes(32));
        $guest = TableGuest::create([
            'tenant_id' => $table->tenant_id,
            'dining_table_id' => $table->id,
            'token_hash' => self::hash($token),
            'last_seen_at' => now(),
        ]);

        return ['guest' => $guest, 'token' => $token];
    }

    /** Returns the guest only when the token belongs to this table (and so to its tenant). */
    public function resolve(?string $token, DiningTable $table): ?TableGuest
    {
        if ($token === null || ! preg_match('/^[a-f0-9]{64}$/', $token)) {
            return null;
        }

        return TableGuest::query()
            ->where('token_hash', self::hash($token))
            ->where('dining_table_id', $table->id)
            ->first();
    }

    public static function hash(string $token): string
    {
        return hash('sha256', $token);
    }
}
