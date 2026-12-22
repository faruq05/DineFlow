<?php

namespace App\Modules\Ordering\Http;

use App\Http\Controllers\Controller;
use App\Modules\Billing\Models\Payment;
use App\Modules\Marketing\Models\Coupon;
use App\Modules\Ordering\CartPricer;
use App\Modules\Ordering\ItemProgress;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\OrderPayload;
use App\Modules\Ordering\OrderPlacer;
use App\Modules\Ordering\OrderStatus;
use App\Modules\QRManagement\Models\DiningTable;
use App\Support\Idempotency\Idempotency;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Staff board (polled). Any staff role may move an order along the state machine. */
class StaffOrderController extends Controller
{
    public function index(): JsonResponse
    {
        $orders = Order::query()->with(['items', 'statusLogs', 'review'])->whereIn('status', OrderStatus::active())->orderBy('id')->limit(200)->get();

        return response()->json(['data' => $orders->map(fn ($o) => OrderPayload::of($o, staff: true))->values()]);
    }

    /** Every order of one day, finished and cancelled ones included. Restaurant's own time zone. */
    public function history(Request $request, TenantContext $context): JsonResponse
    {
        $data = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']]);
        $zone = $context->get()->timezone;
        $day = CarbonImmutable::parse($data['date'] ?? CarbonImmutable::now($zone)->toDateString(), $zone)->startOfDay();
        $orders = Order::query()->with(['items', 'statusLogs', 'review'])
            ->whereBetween('created_at', [$day->utc(), $day->endOfDay()->utc()])
            ->latest('id')->limit(500)->get();

        return response()->json(['data' => $orders->map(fn ($o) => OrderPayload::of($o, staff: true))->values()]);
    }

    /** A waiter takes an order at the table. No phone code: the staff member is signed in. */
    public function store(Request $request, OrderPlacer $placer, TenantContext $context): JsonResponse
    {
        $data = $request->validate(CartPricer::rules() + ['table_id' => ['required', 'integer']]);
        $key = Idempotency::key($request);
        $table = DiningTable::query()->where('is_active', true)->findOrFail($data['table_id']);

        $result = $placer->place($context->get(), $table, $key, [
            'name' => $request->user()->name,
            'phone' => '',
            'lines' => $data['lines'],
        ], $request->user()->id);

        return response()->json(['data' => OrderPayload::of($result['order']->load(['items', 'statusLogs', 'review']), staff: true)], $result['replayed'] ? 200 : 201);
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
                // A cancelled order gives its coupon back.
                Coupon::query()->where('used_order_id', $model->id)->update(['used_order_id' => null, 'used_at' => null]);
            }

            OrderStatusLog::create([
                'order_id' => $model->id,
                'from_status' => $model->status->value,
                'to_status' => $to->value,
                'user_id' => $request->user()->id,
            ]);
            // Moving the whole order moves every dish with it.
            ItemProgress::cascade($model, $to->value);
            $model->status = $to;
            $model->save();

            return $model;
        });

        return response()->json(['data' => OrderPayload::of($model->load(['items', 'statusLogs', 'review']), staff: true)]);
    }

    /** One dish (or some of its units) moves to the next stage: Preparing, Ready or Served. Any staff role. */
    public function advanceItem(Request $request, string $order, string $item): JsonResponse
    {
        $data = $request->validate([
            'to' => ['required', 'in:preparing,ready,served'],
            'qty' => ['sometimes', 'integer', 'min:1', 'max:999'],
        ]);

        $model = DB::transaction(function () use ($request, $order, $item, $data) {
            $model = Order::query()->where('public_id', $order)->lockForUpdate()->firstOrFail();
            $line = OrderItem::query()->where('order_id', $model->id)->whereKey($item)->firstOrFail();
            // Without a count, every unit still waiting at this stage moves ("mark all").
            ItemProgress::advance($model, $line, $data['to'], $data['qty'] ?? self::remaining($line, $data['to']), $request->user()->id);

            return $model;
        });

        return response()->json(['data' => OrderPayload::of($model->refresh()->load(['items', 'statusLogs', 'review']), staff: true)]);
    }

    /** Every unit still waiting at this stage: the count a "mark all" moves. */
    private static function remaining(OrderItem $line, string $to): int
    {
        return match ($to) {
            'preparing' => (int) $line->qty - (int) $line->preparing_qty,
            'ready' => (int) $line->preparing_qty - (int) $line->ready_qty,
            default => (int) $line->ready_qty - (int) $line->served_qty,
        };
    }
}
