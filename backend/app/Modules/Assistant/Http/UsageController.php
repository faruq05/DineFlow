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
                'failed' => $set->where('status', '!=', 'ok')->count(),
                'input_tokens' => (int) $set->sum('input_tokens'),
                'output_tokens' => (int) $set->sum('output_tokens'),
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
            'failures' => $rows->where('status', '!=', 'ok')->groupBy('status')->map->count(),
            'recent_errors' => $all->where('status', '!=', 'ok')->take(10)->map(fn ($r) => [
                'at' => $r->created_at->toIso8601String(), 'status' => $r->status, 'detail' => $r->error_detail, 'test' => $r->is_test, 'purpose' => $r->purpose,
            ])->values(),
            'other_calls' => [
                'playground' => $summary($all->where('is_test', true)->where('purpose', 'turn')),
                'summaries' => $summary($all->where('purpose', 'summary')),
            ],
        ]);
    }
}
