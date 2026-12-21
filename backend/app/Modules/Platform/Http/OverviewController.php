<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Permissions;
use App\Modules\Platform\PlatformStats;
use App\Modules\PlatformFinance\FinanceStats;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The whole platform at a glance. Real figures only; what the data cannot support is listed as unavailable. */
class OverviewController extends Controller
{
    public function index(Request $request, PlatformStats $stats, FinanceStats $finance): JsonResponse
    {
        $days = (int) ($request->validate(['days' => ['nullable', 'in:7,30,90']])['days'] ?? 30);
        $rows = $stats->rows($days);
        $zone = PlatformStats::platformZone();
        $daily = $stats->daily($days, $zone);
        $today = $daily[array_key_last($daily)];
        $since = CarbonImmutable::now('UTC')->subDays($days);

        $active = $rows->filter(fn (array $r) => $r['tenant']->status === 'active');
        $byCurrency = $rows->groupBy(fn (array $r) => $r['tenant']->currency)->map(fn ($group, string $currency) => [
            'currency' => $currency,
            'restaurants' => $group->count(),
            'in_period' => $group->sum('sales'),
            'previous_period' => $group->sum('prev_sales'),
            'today' => (int) ($today['sales'][$currency] ?? 0),
            'average_order' => $group->sum('orders') > 0 ? intdiv($group->sum('sales'), $group->sum('orders')) : 0,
        ])->sortByDesc('in_period')->values();

        $reviewCount = $rows->sum('reviews');
        $okRequests = $rows->sum(fn (array $r) => $r['ai']['ok']);

        $attention = $rows->flatMap(fn (array $r) => array_map(
            fn (array $flag) => $flag + ['restaurant' => ['id' => $r['tenant']->public_id, 'name' => $r['tenant']->name]],
            $r['flags'],
        ))->values();

        return response()->json(['data' => [
            // Money figures only for staff who may see finance; others get null, not a blank card.
            'finance' => Permissions::userHas($request->user(), 'payments.view') ? $finance->overview($days) : null,
            'period_days' => $days,
            'timezone' => $zone,
            'restaurants' => [
                'total' => $rows->count(),
                'active' => $active->count(),
                'suspended' => $rows->count() - $active->count(),
                'new_in_period' => $rows->filter(fn (array $r) => $r['tenant']->created_at->gte($since))->count(),
                'inactive' => $attention->where('kind', 'inactive')->count(),
                'never_ordered' => $rows->where('orders_all', 0)->count(),
            ],
            'orders' => [
                'in_period' => $rows->sum('orders'),
                'previous_period' => $rows->sum('prev_orders'),
                'today' => $today['orders'],
                'cancelled_in_period' => $rows->sum('cancelled'),
            ],
            'sales' => $byCurrency,
            'reviews' => [
                'count' => $reviewCount,
                // Weighted by how many reviews each restaurant has, not an average of averages.
                'average' => $reviewCount > 0 ? round($rows->sum(fn (array $r) => ($r['rating'] ?? 0) * $r['reviews']) / $reviewCount, 1) : null,
            ],
            'ai' => [
                'requests' => $rows->sum(fn (array $r) => $r['ai']['requests']),
                'failed' => $rows->sum(fn (array $r) => $r['ai']['failed']),
                'tokens_in' => $rows->sum(fn (array $r) => $r['ai']['tokens_in']),
                'tokens_out' => $rows->sum(fn (array $r) => $r['ai']['tokens_out']),
                'avg_latency_ms' => $okRequests > 0 ? (int) round($rows->sum(fn (array $r) => $r['ai']['latency_ms'] * $r['ai']['ok']) / $okRequests) : null,
            ],
            'daily' => $daily,
            'ranking' => $rows->filter(fn (array $r) => $r['orders'] > 0)->sortByDesc('orders')->take(8)->map(fn (array $r) => [
                'id' => $r['tenant']->public_id, 'name' => $r['tenant']->name, 'currency' => $r['tenant']->currency,
                'orders' => $r['orders'], 'sales' => $r['sales'], 'trend_percent' => $r['trend_percent'],
            ])->values(),
            'attention' => $attention,
            'rules' => PlatformStats::rules(),
            // Not tracked by DineFlow yet. Shown as such rather than as a made-up zero.
            'unavailable' => ['subscriptions', 'sms_usage', 'whatsapp_usage', 'system_health'],
        ]]);
    }
}
