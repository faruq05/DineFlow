<?php

namespace App\Modules\Ordering\Http;

use App\Http\Controllers\Controller;
use App\Modules\Billing\Models\Payment;
use App\Modules\Ordering\CartPricer;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\OrderPayload;
use App\Modules\Ordering\OrderPlacer;
use App\Modules\Ordering\OrderStatus;
use App\Modules\QRManagement\Models\DiningTable;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Staff board (polled). Any staff role may move an order along the state machine. */
class StaffOrderController extends Controller
{
    public function index(): JsonResponse
    {
        $orders = Order::query()->with(['items', 'statusLogs'])->whereIn('status', OrderStatus::active())->orderBy('id')->limit(200)->get();

        return response()->json(['data' => $orders->map(fn ($o) => OrderPayload::of($o, staff: true))->values()]);
    }

    /** A waiter takes an order at the table. No phone code: the staff member is signed in. */
    public function store(Request $request, OrderPlacer $placer, TenantContext $context): JsonResponse
    {
        $data = $request->validate(CartPricer::rules() + ['table_id' => ['required', 'integer']]);
        $key = (string) $request->header('Idempotency-Key');
        abort_unless(preg_match('/^[A-Za-z0-9_-]{8,100}$/', $key) === 1, 422, 'Idempotency-Key header is required.');
        $table = DiningTable::query()->where('is_active', true)->findOrFail($data['table_id']);

        $result = $placer->place($context->get(), $table, $key, [
            'name' => $request->user()->name,
            'phone' => '',
            'lines' => $data['lines'],
        ], $request->user()->id);

        return response()->json(['data' => OrderPayload::of($result['order']->load(['items', 'statusLogs']), staff: true)], $result['replayed'] ? 200 : 201);
    }

    public function updateStatus(Request $request, string $order): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', Rule::enum(OrderStatus::class)],
            'reason' => ['nullable', 'string', 'max:200'],
        ]);
        $to = OrderStatus::from($data['status']);

        $model = DB::transaction(function () use ($request, $order, $to, $data) {
            $model = Order::query()->where('public_id', $order)->lockForUpdate()->firstOrFail();
            abort_unless(in_array($to, $model->status->next(), true), 409, "Cannot move {$model->status->value} to {$to->value}.");
            if ($to === OrderStatus::Cancelled) {
                abort_if($model->payment_status === 'Paid', 409, 'This order is paid. Refund it first.');
                if ($model->payment_status === 'Pending') {
                    Payment::query()->whereKey($model->payment_id)->update(['status' => 'Failed']);
                    $model->payment_status = 'Unpaid';
                }
                $model->cancel_reason = $data['reason'] ?? null;
            }

            OrderStatusLog::create([
                'order_id' => $model->id,
                'from_status' => $model->status->value,
                'to_status' => $to->value,
                'user_id' => $request->user()->id,
            ]);
            $model->status = $to;
            $model->save();

            return $model;
        });

        return response()->json(['data' => OrderPayload::of($model->load(['items', 'statusLogs']), staff: true)]);
    }
}
