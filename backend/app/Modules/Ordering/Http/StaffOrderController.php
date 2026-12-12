<?php

namespace App\Modules\Ordering\Http;

use App\Http\Controllers\Controller;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\OrderPayload;
use App\Modules\Ordering\OrderStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Staff board (polled). Any staff role may move an order along the state machine. */
class StaffOrderController extends Controller
{
    public function index(): JsonResponse
    {
        $orders = Order::query()->with('items')->whereIn('status', OrderStatus::active())->orderBy('id')->limit(200)->get();

        return response()->json(['data' => $orders->map(fn ($o) => OrderPayload::of($o, staff: true))->values()]);
    }

    public function updateStatus(Request $request, string $order): JsonResponse
    {
        $data = $request->validate(['status' => ['required', Rule::enum(OrderStatus::class)]]);
        $to = OrderStatus::from($data['status']);

        $model = DB::transaction(function () use ($request, $order, $to) {
            $model = Order::query()->where('public_id', $order)->lockForUpdate()->firstOrFail();
            abort_unless(in_array($to, $model->status->next(), true), 409, "Cannot move {$model->status->value} to {$to->value}.");

            OrderStatusLog::create([
                'order_id' => $model->id,
                'from_status' => $model->status->value,
                'to_status' => $to->value,
                'user_id' => $request->user()->id,
            ]);
            $model->update(['status' => $to]);

            return $model;
        });

        return response()->json(['data' => OrderPayload::of($model->load('items'), staff: true)]);
    }
}
