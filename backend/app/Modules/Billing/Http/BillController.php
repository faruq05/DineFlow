<?php

namespace App\Modules\Billing\Http;

use App\Http\Controllers\Controller;
use App\Modules\Billing\BillingService;
use App\Modules\Billing\Models\Payment;
use App\Modules\Ordering\BillCalculator;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\TableSession;
use App\Modules\Ordering\OrderPayload;
use App\Modules\Ordering\OrderStatus;
use App\Support\Idempotency\Idempotency;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Running bills per table, settling at the counter, and refunds. */
class BillController extends Controller
{
    /** Open table sessions with their running bill. */
    public function index(): JsonResponse
    {
        $sessions = TableSession::query()->where('status', 'open')->orderBy('id')->get();
        $orders = Order::query()->with(['items', 'statusLogs', 'review'])
            ->whereIn('table_session_id', $sessions->modelKeys())
            ->where('status', '!=', OrderStatus::Cancelled->value)
            ->orderBy('id')->get()->groupBy('table_session_id');

        return response()->json(['data' => $sessions->map(function (TableSession $s) use ($orders) {
            $list = $orders->get($s->id, collect());
            if ($list->isEmpty()) {
                return null;
            }
            $owing = $list->whereIn('payment_status', BillingService::OWING);

            return [
                'id' => $s->public_id,
                'table_id' => $s->dining_table_id,
                'table' => $list->first()->table_name,
                'opened_at' => $s->created_at->toIso8601String(),
                'totals' => [
                    'subtotal' => (int) $list->sum('subtotal_minor'),
                    'discount' => (int) $list->sum('discount_minor'),
                    'charges' => BillCalculator::combine($list->pluck('charges')),
                    'total' => (int) $list->sum('total_minor'),
                    'due' => (int) $owing->sum('total_minor'),
                ],
                'orders' => $list->map(fn ($o) => OrderPayload::of($o, staff: true))->values(),
            ];
        })->filter()->values()]);
    }

    public function settle(Request $request, BillingService $billing, string $session): JsonResponse
    {
        $data = $request->validate(['method' => ['nullable', 'in:cash,card']]);
        $key = Idempotency::key($request);

        $payment = $billing->settle($session, $data['method'] ?? null, $key, $request->user()->id);

        return response()->json(['payment' => $payment ? BillingService::payload($payment) : null]);
    }

    /** Recent payments, newest first, for refunds and the cashier history. */
    public function payments(): JsonResponse
    {
        $payments = Payment::query()->whereIn('status', ['Paid', 'Refunded'])->latest('id')->limit(50)->get();
        $orders = Order::query()->whereIn('payment_id', $payments->modelKeys())->orderBy('id')->get()->groupBy('payment_id');

        $bills = TableSession::query()->whereIn('id', $payments->pluck('table_session_id'))->get()->keyBy('id');

        return response()->json(['data' => $payments->map(fn (Payment $p) => BillingService::payload($p) + [
            'bill' => $bills->get($p->table_session_id)?->bill_snapshot,
            'table' => $orders->get($p->id)?->first()?->table_name,
            'orders' => $orders->get($p->id, collect())->map(fn ($o) => '#'.$o->number)->values(),
        ])]);
    }

    public function refund(Request $request, BillingService $billing, string $payment): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'max:200']]);

        return response()->json(['payment' => BillingService::payload($billing->refund($payment, $data['reason']))]);
    }
}
