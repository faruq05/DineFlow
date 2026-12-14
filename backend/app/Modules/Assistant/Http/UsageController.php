<?php

namespace App\Modules\Assistant\Http;

use App\Http\Controllers\Controller;
use App\Modules\Assistant\Models\AssistantUsage;
use Illuminate\Http\JsonResponse;

/** Owner view: how much the AI waiter was used today and over 30 days, by provider and model. */
class UsageController extends Controller
{
    public function index(): JsonResponse
    {
        $since = now()->subDays(30);
        $rows = AssistantUsage::query()->where('created_at', '>=', $since)->get();
        $today = $rows->where('created_at', '>=', now()->startOfDay());

        $summary = fn ($set) => [
            'turns' => $set->count(),
            'ok' => $set->where('status', 'ok')->count(),
            'failed' => $set->where('status', '!=', 'ok')->count(),
            'input_tokens' => $set->sum('input_tokens'),
            'output_tokens' => $set->sum('output_tokens'),
            'avg_latency_ms' => (int) round((float) $set->where('status', 'ok')->avg('latency_ms')),
        ];

        return response()->json([
            'today' => $summary($today),
            'last_30_days' => $summary($rows),
            'by_model' => $rows->where('status', 'ok')->groupBy(fn ($r) => ($r->provider ?? '?').' / '.($r->model ?? '?'))
                ->map(fn ($set, $key) => ['model' => $key] + $summary($set))->values(),
            'failures' => $rows->where('status', '!=', 'ok')->groupBy('status')->map->count(),
        ]);
    }
}
