<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\PlatformSettings;
use App\Modules\PlatformFinance\Billing;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * What each restaurant used in a month (AI calls and tokens, one-time-code SMS), and what that probably cost, beside the costs
 * actually recorded as expenses. Counts are read from the usage logs; estimated costs need a unit cost in settings.
 */
class PlatformUsageController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        [$month, $from, $until] = $this->window($request);

        $ai = DB::table('assistant_usage')->where('created_at', '>=', $from)->where('created_at', '<', $until)->groupBy('tenant_id')
            ->selectRaw('tenant_id, count(*) as calls, coalesce(sum(input_tokens),0) as input_tokens, coalesce(sum(output_tokens),0) as output_tokens')->get()->keyBy('tenant_id');
        $sms = DB::table('otp_challenges')->where('created_at', '>=', $from)->where('created_at', '<', $until)->groupBy('tenant_id')
            ->selectRaw('tenant_id, count(*) as sent')->get()->keyBy('tenant_id');

        $smsUnit = $this->unit('unit_cost_sms_minor');
        $aiUnit = $this->unit('unit_cost_ai_1k_tokens_minor');
        $ids = $ai->keys()->merge($sms->keys())->unique()->values()->all();
        $names = DB::table('tenants')->whereIn('id', $ids)->pluck('name', 'id');
        $publicIds = DB::table('tenants')->whereIn('id', $ids)->pluck('public_id', 'id');

        $rows = [];
        foreach ($ids as $id) {
            $a = $ai[$id] ?? null;
            $tokens = $a === null ? 0 : (int) $a->input_tokens + (int) $a->output_tokens;
            $sent = (int) ($sms[$id]->sent ?? 0);
            $rows[] = [
                'restaurant_id' => $publicIds[$id], 'restaurant' => $names[$id] ?? '',
                'ai_calls' => $a === null ? 0 : (int) $a->calls, 'ai_tokens' => $tokens, 'sms_sent' => $sent,
                'ai_cost_minor' => $aiUnit === null ? null : intdiv($tokens * $aiUnit, 1000),
                'sms_cost_minor' => $smsUnit === null ? null : $sent * $smsUnit,
            ];
        }
        usort($rows, fn (array $x, array $y) => [$y['ai_tokens'], $y['sms_sent']] <=> [$x['ai_tokens'], $x['sms_sent']]);

        $recorded = DB::table('platform_expenses as e')->join('finance_categories as c', 'c.id', '=', 'e.category_id')
            ->where('e.status', '<>', 'void')->where('e.incurred_on', '>=', $from)->where('e.incurred_on', '<', $until)->whereIn('c.key', ['ai', 'messaging', 'hosting'])
            ->groupBy('c.key')->selectRaw('c.key as k, sum(e.amount_minor) as total')->pluck('total', 'k');

        return response()->json(['data' => [
            'month' => $month, 'currency' => Billing::currency(), 'restaurants' => $rows,
            'totals' => [
                'ai_calls' => array_sum(array_column($rows, 'ai_calls')), 'ai_tokens' => array_sum(array_column($rows, 'ai_tokens')), 'sms_sent' => array_sum(array_column($rows, 'sms_sent')),
                'ai_cost_minor' => $aiUnit === null ? null : array_sum(array_column($rows, 'ai_cost_minor')),
                'sms_cost_minor' => $smsUnit === null ? null : array_sum(array_column($rows, 'sms_cost_minor')),
            ],
            'recorded_costs' => ['ai_minor' => (int) ($recorded['ai'] ?? 0), 'messaging_minor' => (int) ($recorded['messaging'] ?? 0), 'hosting_minor' => (int) ($recorded['hosting'] ?? 0)],
            'whatsapp' => DB::table('platform_messages')->where('channel', 'whatsapp')->where('status', 'sent')->where('created_at', '>=', $from)->where('created_at', '<', $until)->count(),
        ]]);
    }

    /** The log rows behind one restaurant's count, newest first (at most 500; `total` says how many there are). */
    public function records(Request $request): JsonResponse
    {
        $request->validate(['kind' => ['required', 'in:ai,sms'], 'restaurant_id' => ['required', 'string', 'size:26']]);
        [, $from, $until] = $this->window($request);
        $tenant = DB::table('tenants')->where('public_id', $request->query('restaurant_id'))->first() ?? abort(404);

        if ($request->query('kind') === 'ai') {
            $query = DB::table('assistant_usage')->where('tenant_id', $tenant->id)->where('created_at', '>=', $from)->where('created_at', '<', $until);
            $rows = (clone $query)->orderByDesc('id')->limit(500)->get(['created_at', 'provider', 'model', 'input_tokens', 'output_tokens', 'status', 'tokens_estimated'])
                ->map(fn (stdClass $r) => ['at' => substr((string) $r->created_at, 0, 16), 'label' => trim(($r->provider ?? '').' '.($r->model ?? '')),
                    'input_tokens' => (int) $r->input_tokens, 'output_tokens' => (int) $r->output_tokens, 'status' => $r->status, 'estimated' => (bool) $r->tokens_estimated])->all();
        } else {
            $query = DB::table('otp_challenges')->where('tenant_id', $tenant->id)->where('created_at', '>=', $from)->where('created_at', '<', $until);
            $rows = (clone $query)->orderByDesc('id')->limit(500)->get(['created_at', 'phone'])
                ->map(fn (stdClass $r) => ['at' => substr((string) $r->created_at, 0, 16), 'label' => '***'.substr((string) $r->phone, -3)])->all();
        }

        return response()->json(['data' => $rows, 'total' => $query->count()]);
    }

    /** @return array{0: string, 1: string, 2: string} month, first day, first day after */
    private function window(Request $request): array
    {
        $request->validate(['month' => ['sometimes', 'date_format:Y-m']]);
        $tz = config('dineflow.platform_timezone', 'Asia/Dhaka');
        $start = CarbonImmutable::parse((string) ($request->query('month') ?: CarbonImmutable::now($tz)->format('Y-m')).'-01', $tz)->startOfDay();

        return [$start->format('Y-m'), $start->utc()->toDateTimeString(), $start->addMonth()->utc()->toDateTimeString()];
    }

    private function unit(string $key): ?int
    {
        $v = PlatformSettings::get($key);

        return $v === '' ? null : (int) $v;
    }
}
