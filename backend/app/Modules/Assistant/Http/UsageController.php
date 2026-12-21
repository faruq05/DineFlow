<?php

namespace App\Modules\Assistant\Http;

use App\Http\Controllers\Controller;
use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use App\Modules\Assistant\Models\AssistantUsage;
use Illuminate\Http\JsonResponse;

/**
 * Owner view of how the AI waiter is doing: guest traffic today and over 30 days. Playground calls are
 * counted apart. Token counts only: no money is shown until provider prices are verified.
 */
class UsageController extends Controller
{
    public function index(): JsonResponse
    {
        $since = now()->subDays(30);
        $all = AssistantUsage::query()->where('created_at', '>=', $since)->orderByDesc('id')->get();
        $rows = $all->where('is_test', false)->where('purpose', 'turn')->values();
        $today = $rows->filter(fn ($r) => $r->created_at >= now()->startOfDay());

        $summary = function ($set) {
            $ok = $set->where('status', 'ok');
            $latency = $ok->pluck('latency_ms')->sort()->values();

            return [
                'turns' => $set->count(),
                'ok' => $ok->count(),
                'failed' => $set->whereNotIn('status', ['ok', 'cancelled'])->count(),
                'cancelled' => $set->where('status', 'cancelled')->count(),
                'timeouts' => (int) $set->sum('timeouts'),
                'fallbacks' => $set->where('fallback', true)->count(),
                'avg_first_reply_ms' => (int) round((float) $ok->whereNotNull('ttft_ms')->avg('ttft_ms')),
                'avg_provider_ms' => (int) round((float) $ok->whereNotNull('provider_ms')->avg('provider_ms')),
                'avg_model_calls' => round((float) $ok->where('model_calls', '>', 0)->avg('model_calls'), 1),
                'input_tokens' => (int) $set->sum('input_tokens'),
                'output_tokens' => (int) $set->sum('output_tokens'),
                'estimated_turns' => $set->where('tokens_estimated', true)->count(),
                'avg_latency_ms' => (int) round((float) $ok->avg('latency_ms')),
                'p95_latency_ms' => (int) ($latency[max(0, (int) ceil($latency->count() * 0.95) - 1)] ?? 0),
                'tool_ok' => (int) $set->sum('tool_ok'),
                'tool_failed' => (int) $set->sum('tool_failed'),
                'replies_corrected' => (int) $set->sum('guarded'),
            ];
        };
        $guests = AssistantConversation::query()->where('kind', 'guest')->where('created_at', '>=', $since)->pluck('id');

        return response()->json([
            'today' => $summary($today),
            'last_30_days' => $summary($rows),
            'conversations' => $guests->count(),
            'messages' => AssistantMessage::query()->whereIn('conversation_id', $guests)->where('role', 'guest')->count(),
            'by_model' => $rows->where('status', 'ok')->groupBy(fn ($r) => ($r->provider ?? '?').' / '.($r->model ?? '?'))
                ->map(fn ($set, $key) => ['model' => $key] + $summary($set))->values(),
            'failures' => $rows->whereNotIn('status', ['ok', 'cancelled'])->groupBy('status')->map->count(),
            'recent_errors' => $all->whereNotIn('status', ['ok', 'cancelled'])->take(10)->map(fn ($r) => [
                'at' => $r->created_at->toIso8601String(), 'status' => $r->status, 'detail' => $r->error_detail, 'test' => $r->is_test, 'purpose' => $r->purpose,
            ])->values(),
            'other_calls' => [
                'playground' => $summary($all->where('is_test', true)->where('purpose', 'turn')),
                'summaries' => $summary($all->where('purpose', 'summary')),
            ],
        ]);
    }
}
