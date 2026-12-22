<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Messaging\Providers;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

/**
 * Meta's calls to us: the one-off address check, then delivery updates. Public, so every update must carry a valid
 * signature made with the app secret; until the slots are filled everything is refused.
 */
class WhatsAppWebhookController extends Controller
{
    /** A later status never goes back to an earlier one, whatever order the calls arrive in. */
    private const ORDER = ['sent' => 1, 'delivered' => 2, 'read' => 3, 'failed' => 4];

    public function verify(Request $request): Response
    {
        $token = Providers::secret('whatsapp', 'verify_token');
        abort_unless($token !== null && $request->query('hub_mode') === 'subscribe' && hash_equals($token, (string) $request->query('hub_verify_token')), 403);

        return response((string) $request->query('hub_challenge'), 200, ['Content-Type' => 'text/plain']);
    }

    public function receive(Request $request): Response
    {
        $secret = Providers::secret('whatsapp', 'app_secret');
        abort_unless($secret !== null, 403);
        $expected = 'sha256='.hash_hmac('sha256', $request->getContent(), $secret);
        abort_unless(hash_equals($expected, (string) $request->header('X-Hub-Signature-256')), 403);

        foreach ((array) $request->input('entry', []) as $entry) {
            foreach ((array) data_get($entry, 'changes', []) as $change) {
                foreach ((array) data_get($change, 'value.statuses', []) as $status) {
                    $this->apply((string) data_get($status, 'id'), (string) data_get($status, 'status'));
                }
            }
        }

        return response('', 200);
    }

    private function apply(string $id, string $status): void
    {
        $rank = self::ORDER[$status] ?? null;
        if ($id === '' || $rank === null) {
            return;
        }
        DB::table('platform_messages')->where('provider_message_id', $id)
            ->whereIn('status', array_keys(array_filter(self::ORDER, fn (int $r) => $r < $rank)))
            ->update(['status' => $status]);
    }
}
