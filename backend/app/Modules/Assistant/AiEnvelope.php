<?php

namespace App\Modules\Assistant;

use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Ordering\Guests\TableGuest;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;

/**
 * The envelope says which restaurant and conversation a tool call is for. Laravel signs it with a key
 * the AI service does not have; the AI service only passes the string back. So the model and Node can
 * neither forge nor change the tenant, table or guest.
 */
final class AiEnvelope
{
    private const TTL_SECONDS = 120;

    public static function issue(AssistantConversation $conversation, string $turnId): string
    {
        $payload = rtrim(strtr(base64_encode(json_encode([
            't' => $conversation->tenant_id,
            'd' => $conversation->dining_table_id,
            'g' => $conversation->guest_id,
            'c' => $conversation->public_id,
            'k' => $conversation->kind ?? 'guest',
            'u' => $turnId,
            'exp' => now()->timestamp + self::TTL_SECONDS,
        ])), '+/', '-_'), '=');

        return $payload.'.'.self::mac($payload);
    }

    /**
     * Checks the signature and expiry, then loads the real records inside their tenant.
     *
     * @return array{conversation: AssistantConversation, turn: string}|null
     */
    public static function open(?string $envelope, TenantContext $context): ?array
    {
        if (! is_string($envelope) || substr_count($envelope, '.') !== 1) {
            return null;
        }
        [$payload, $mac] = explode('.', $envelope);
        if (! hash_equals(self::mac($payload), $mac)) {
            return null;
        }
        $data = json_decode((string) base64_decode(strtr($payload, '-_', '+/')), true);
        if (! is_array($data) || ($data['exp'] ?? 0) < now()->timestamp) {
            return null;
        }

        $tenant = Tenant::query()->find($data['t'] ?? 0);
        if ($tenant === null) {
            return null;
        }
        $context->set($tenant);

        $conversation = AssistantConversation::query()->where('public_id', $data['c'] ?? '')->where('kind', $data['k'] ?? 'guest')->first();
        if ($conversation === null) {
            return null;
        }
        // A guest conversation stays usable only while its guest and table are.
        if (! $conversation->isPlayground()) {
            $guest = TableGuest::query()->where('dining_table_id', $conversation->dining_table_id)->find($data['g'] ?? 0);
            $table = DiningTable::query()->where('is_active', true)->find($data['d'] ?? 0);
            if ($guest === null || $table === null || $conversation->guest_id !== $guest->id || $conversation->dining_table_id !== $table->id) {
                return null;
            }
        }

        return ['conversation' => $conversation, 'turn' => (string) ($data['u'] ?? '')];
    }

    private static function mac(string $payload): string
    {
        $key = hash_hmac('sha256', 'dineflow-ai-envelope', (string) config('app.key'));

        return hash_hmac('sha256', $payload, $key);
    }
}
