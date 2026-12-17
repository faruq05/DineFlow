<?php

namespace App\Modules\Menu;

use App\Modules\Ordering\OrderStatus;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * The dishes that really sell: the most ordered of the last 30 days, and only once there are enough
 * orders to mean something. An owner can pin a dish as popular or take it out.
 */
final class Popularity
{
    /** @return list<int> menu item ids, best first */
    public static function fromSales(int $top, int $minOrders): array
    {
        $tenant = app(TenantContext::class)->requireId();

        return Cache::remember("popular:$tenant:$top:$minOrders", app()->runningUnitTests() ? 0 : 600, function () use ($tenant, $top, $minOrders) {
            $orders = DB::table('orders')->where('tenant_id', $tenant)->where('status', '!=', OrderStatus::Cancelled->value)
                ->where('created_at', '>=', now()->subDays(30));
            if ((clone $orders)->count() < $minOrders) {
                return [];
            }

            return DB::table('order_items')->whereIn('order_id', $orders->select('id'))->whereNotNull('menu_item_id')
                ->groupBy('menu_item_id')->orderByRaw('sum(qty) desc, menu_item_id')->limit($top)
                ->pluck('menu_item_id')->map(fn ($id) => (int) $id)->all();
        });
    }
}
