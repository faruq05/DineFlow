<?php

namespace App\Modules\Platform;

use App\Modules\Tenancy\Models\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Numbers for the platform admin, worked out from real order, review and AI records only.
 * "Sales" means the same as in each restaurant's own report: the total of every order that
 * was not cancelled. Money is never added across currencies.
 */
class PlatformStats
{
    public const INACTIVE_DAYS = 7;

    public const DROP_MIN_ORDERS = 20;

    public const DROP_BELOW_PERCENT = 50;

    public const CANCEL_MIN_ORDERS = 10;

    public const CANCEL_AT_PERCENT = 25;

    public const AI_MIN_REQUESTS = 10;

    public const AI_FAIL_AT_PERCENT = 30;

    public const RATING_MIN_REVIEWS = 5;

    public const RATING_BELOW = 3.0;

    /** The thresholds behind every warning, so the screen can state them. @return array<string, int|float> */
    public static function rules(): array
    {
        return [
            'inactive_days' => self::INACTIVE_DAYS,
            'drop_min_orders' => self::DROP_MIN_ORDERS,
            'drop_below_percent' => self::DROP_BELOW_PERCENT,
            'cancel_min_orders' => self::CANCEL_MIN_ORDERS,
            'cancel_at_percent' => self::CANCEL_AT_PERCENT,
            'ai_min_requests' => self::AI_MIN_REQUESTS,
            'ai_fail_at_percent' => self::AI_FAIL_AT_PERCENT,
            'rating_min_reviews' => self::RATING_MIN_REVIEWS,
            'rating_below' => self::RATING_BELOW,
        ];
    }

    public static function platformZone(): string
    {
        return (string) config('dineflow.platform_timezone', 'Asia/Dhaka');
    }

    /**
     * One row of figures per restaurant (all of them, or just one), for the last $days days.
     *
     * @return Collection<int, array<string, mixed>> keyed by tenant id
     */
    public function rows(int $days, ?int $tenantId = null): Collection
    {
        $now = CarbonImmutable::now('UTC');
        $at = fn (int $back) => $now->subDays($back)->toDateTimeString();
        [$from, $before, $d7, $d14, $d30] = [$at($days), $at($days * 2), $at(7), $at(14), $at(30)];
        $where = $tenantId === null ? '' : 'where tenant_id = ?';
        $only = $tenantId === null ? [] : [$tenantId];

        $orders = collect(DB::select("
            select tenant_id,
              count(*) filter (where status <> 'Cancelled') as orders_all,
              coalesce(sum(total_minor) filter (where status <> 'Cancelled'), 0) as sales_all,
              max(created_at) filter (where status <> 'Cancelled') as last_order_at,
              count(*) filter (where status <> 'Cancelled' and created_at >= ?) as orders,
              coalesce(sum(total_minor) filter (where status <> 'Cancelled' and created_at >= ?), 0) as sales,
              count(*) filter (where status = 'Cancelled' and created_at >= ?) as cancelled,
              count(*) filter (where status <> 'Cancelled' and created_at >= ? and created_at < ?) as prev_orders,
              coalesce(sum(total_minor) filter (where status <> 'Cancelled' and created_at >= ? and created_at < ?), 0) as prev_sales,
              count(*) filter (where status <> 'Cancelled' and created_at >= ?) as orders_7,
              count(*) filter (where status <> 'Cancelled' and created_at >= ? and created_at < ?) as orders_prev7,
              count(*) filter (where created_at >= ?) as placed_30,
              count(*) filter (where status = 'Cancelled' and created_at >= ?) as cancelled_30
            from orders $where group by tenant_id", [$from, $from, $from, $before, $from, $before, $from, $d7, $d14, $d7, $d30, $d30, ...$only]))->keyBy('tenant_id');

        $reviews = collect(DB::select("
            select tenant_id,
              count(*) filter (where created_at >= ?) as reviews,
              avg(rating) filter (where created_at >= ?) as rating,
              count(*) filter (where created_at >= ?) as reviews_30,
              avg(rating) filter (where created_at >= ?) as rating_30
            from order_reviews $where group by tenant_id", [$from, $from, $d30, $d30, ...$only]))->keyBy('tenant_id');

        $ai = collect(DB::select("
            select tenant_id,
              count(*) filter (where created_at >= ?) as requests,
              count(*) filter (where created_at >= ? and status <> 'ok') as failed,
              coalesce(sum(input_tokens) filter (where created_at >= ?), 0) as tokens_in,
              coalesce(sum(output_tokens) filter (where created_at >= ?), 0) as tokens_out,
              coalesce(avg(latency_ms) filter (where created_at >= ? and status = 'ok'), 0) as latency,
              count(*) filter (where created_at >= ? and status = 'ok') as ok,
              count(*) filter (where created_at >= ?) as requests_7,
              count(*) filter (where created_at >= ? and status <> 'ok') as failed_7
            from assistant_usage $where group by tenant_id", [$from, $from, $from, $from, $from, $from, $d7, $d7, ...$only]))->keyBy('tenant_id');

        $count = fn (string $table) => DB::table($table)->when($tenantId, fn ($q) => $q->where('tenant_id', $tenantId))
            ->whereNotNull('tenant_id')->selectRaw('tenant_id, count(*) as c')->groupBy('tenant_id')->pluck('c', 'tenant_id');
        [$staff, $tables, $items] = [$count('users'), $count('dining_tables'), $count('menu_items')];

        /** @var Collection<int, array<string, mixed>> $rows */
        $rows = Tenant::query()->when($tenantId, fn ($q) => $q->whereKey($tenantId))->orderBy('name')->get()->mapWithKeys(function (Tenant $t) use ($orders, $reviews, $ai, $staff, $tables, $items, $now) {
            $o = $orders->get($t->id);
            $r = $reviews->get($t->id);
            $a = $ai->get($t->id);
            $n = fn (mixed $row, string $key): int => (int) ($row->{$key} ?? 0);
            $count = $n($o, 'orders');
            $previous = $n($o, 'prev_orders');
            $last = $o?->last_order_at ? CarbonImmutable::parse($o->last_order_at, 'UTC') : null;
            /** @var array<string, mixed> $row */
            $row = [
                'tenant' => $t,
                'staff' => (int) ($staff[$t->id] ?? 0),
                'tables' => (int) ($tables[$t->id] ?? 0),
                'menu_items' => (int) ($items[$t->id] ?? 0),
                'orders_all' => $n($o, 'orders_all'),
                'sales_all' => $n($o, 'sales_all'),
                'last_order_at' => $last,
                'orders' => $count,
                'sales' => $n($o, 'sales'),
                'cancelled' => $n($o, 'cancelled'),
                'average_order' => $count > 0 ? intdiv($n($o, 'sales'), $count) : 0,
                'prev_orders' => $previous,
                'prev_sales' => $n($o, 'prev_sales'),
                // Null when there is nothing before to compare with: a percentage would mislead.
                'trend_percent' => $previous > 0 ? (int) round(($count - $previous) / $previous * 100) : null,
                'reviews' => $n($r, 'reviews'),
                'rating' => $r?->rating !== null ? round((float) $r->rating, 1) : null,
                'ai' => [
                    'requests' => $n($a, 'requests'), 'failed' => $n($a, 'failed'), 'ok' => $n($a, 'ok'),
                    'tokens_in' => $n($a, 'tokens_in'), 'tokens_out' => $n($a, 'tokens_out'), 'latency_ms' => (int) round((float) ($a->latency ?? 0)),
                ],
            ];
            $row['flags'] = $this->flags($t, $row, [
                'orders_7' => $n($o, 'orders_7'), 'orders_prev7' => $n($o, 'orders_prev7'),
                'placed_30' => $n($o, 'placed_30'), 'cancelled_30' => $n($o, 'cancelled_30'),
                'reviews_30' => $n($r, 'reviews_30'), 'rating_30' => $r?->rating_30 !== null ? round((float) $r->rating_30, 1) : null,
                'ai_7' => $n($a, 'requests_7'), 'ai_failed_7' => $n($a, 'failed_7'),
            ], $now);

            return [$t->id => $row];
        });

        return $rows;
    }

    /**
     * Things worth a look, each with the numbers behind it. Suspended restaurants raise none: they are off on purpose.
     *
     * @param  array<string, mixed>  $row
     * @param  array<string, int|float|null>  $w  fixed 7 and 30 day windows
     * @return list<array<string, mixed>>
     */
    private function flags(Tenant $t, array $row, array $w, CarbonImmutable $now): array
    {
        if ($t->status !== 'active') {
            return [];
        }
        $flags = [];
        $last = $row['last_order_at'];
        if ($t->created_at->lte($now->subDays(self::INACTIVE_DAYS)) && ($last === null || $last->lt($now->subDays(self::INACTIVE_DAYS)))) {
            $flags[] = ['kind' => 'inactive', 'days' => $last ? (int) $last->diffInDays($now) : null];
        }
        if ($w['orders_prev7'] >= self::DROP_MIN_ORDERS && $w['orders_7'] * 100 <= $w['orders_prev7'] * self::DROP_BELOW_PERCENT) {
            $flags[] = ['kind' => 'orders_dropped', 'last_7' => $w['orders_7'], 'previous_7' => $w['orders_prev7']];
        }
        if ($w['placed_30'] >= self::CANCEL_MIN_ORDERS && $w['cancelled_30'] * 100 >= $w['placed_30'] * self::CANCEL_AT_PERCENT) {
            $flags[] = ['kind' => 'high_cancellations', 'cancelled' => $w['cancelled_30'], 'placed' => $w['placed_30']];
        }
        if ($w['ai_7'] >= self::AI_MIN_REQUESTS && $w['ai_failed_7'] * 100 >= $w['ai_7'] * self::AI_FAIL_AT_PERCENT) {
            $flags[] = ['kind' => 'ai_errors', 'failed' => $w['ai_failed_7'], 'requests' => $w['ai_7']];
        }
        if ($w['reviews_30'] >= self::RATING_MIN_REVIEWS && $w['rating_30'] !== null && $w['rating_30'] < self::RATING_BELOW) {
            $flags[] = ['kind' => 'low_rating', 'average' => $w['rating_30'], 'reviews' => $w['reviews_30']];
        }

        return $flags;
    }

    /**
     * Orders and sales per day, in $zone, for the last $days days (empty days are zeros).
     *
     * @return list<array{date: string, orders: int, sales: array<string, int>}>
     */
    public function daily(int $days, string $zone, ?int $tenantId = null): array
    {
        $today = CarbonImmutable::now($zone)->startOfDay();
        $start = $today->subDays($days - 1);
        $rows = DB::select("
            select cast(created_at at time zone 'UTC' at time zone ? as date) as day, currency, count(*) as orders, sum(total_minor) as sales
            from orders where status <> 'Cancelled' and created_at >= ? ".($tenantId === null ? '' : 'and tenant_id = ?').'
            group by day, currency', [$zone, $start->utc()->toDateTimeString(), ...($tenantId === null ? [] : [$tenantId])]);
        $by = collect($rows)->groupBy('day');

        return collect(range(0, $days - 1))->map(function (int $i) use ($start, $by) {
            $date = $start->addDays($i)->toDateString();
            $day = $by->get($date, collect());

            return [
                'date' => $date,
                'orders' => (int) $day->sum('orders'),
                'sales' => $day->mapWithKeys(fn ($r) => [$r->currency => (int) $r->sales])->all(),
            ];
        })->all();
    }
}
