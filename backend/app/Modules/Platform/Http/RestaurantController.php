<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Ordering\Models\Order;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Http\JsonResponse;

/**
 * Platform admin's list of restaurants. Read only, and counts only: no diner or money data.
 * The tenant scope is removed on purpose here; the route is limited to platform admins.
 */
class RestaurantController extends Controller
{
    public function index(): JsonResponse
    {
        $count = fn (string $model) => $model::withoutGlobalScopes()
            ->selectRaw('tenant_id, count(*) as total')->whereNotNull('tenant_id')->groupBy('tenant_id')->pluck('total', 'tenant_id');
        $staff = $count(User::class);
        $tables = $count(DiningTable::class);
        $orders = $count(Order::class);

        return response()->json(['data' => Tenant::query()->orderBy('name')->get()->map(fn (Tenant $t) => [
            'id' => $t->public_id,
            'name' => $t->name,
            'slug' => $t->slug,
            'currency' => $t->currency,
            'created_at' => $t->created_at->toIso8601String(),
            'staff' => (int) ($staff[$t->id] ?? 0),
            'tables' => (int) ($tables[$t->id] ?? 0),
            'orders' => (int) ($orders[$t->id] ?? 0),
        ])]);
    }
}
