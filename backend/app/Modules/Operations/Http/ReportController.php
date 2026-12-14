<?php

namespace App\Modules\Operations\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Billing\Models\Payment;
use App\Modules\Ordering\BillCalculator;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;
use App\Modules\Ordering\Models\OrderReview;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\OrderStatus;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Owner reporting. A "day" is the restaurant's own day, in its time zone. */
class ReportController extends Controller
{
    public function daily(Request $request, TenantContext $context): JsonResponse
    {
        $data = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']]);
        $zone = $context->get()->timezone;
        $day = CarbonImmutable::parse($data['date'] ?? CarbonImmutable::now($zone)->toDateString(), $zone)->startOfDay();
        $range = fn (CarbonImmutable $d) => [$d->utc(), $d->endOfDay()->utc()];
        $sold = fn (CarbonImmutable $d) => Order::query()->whereBetween('created_at', $range($d))
            ->where('status', '!=', OrderStatus::Cancelled->value);

        $orders = $sold($day)->get();
        $payments = Payment::query()->where('status', 'Paid')->whereBetween('paid_at', $range($day))->get();
        $top = OrderItem::query()->whereIn('order_id', $orders->modelKeys())
            ->selectRaw('name, sum(qty) as qty, sum(qty * unit_price_minor) as revenue')
            ->groupBy('name')->orderByDesc('qty')->limit(8)->get();

        $reviews = OrderReview::query()->with('order')->whereBetween('created_at', $range($day))->latest('id')->limit(50)->get();

        return response()->json(['data' => [
            'reviews' => $reviews->map(fn (OrderReview $r) => [
                'order' => '#'.$r->order->number,
                'table' => $r->order->table_name,
                'rating' => $r->rating,
                'comment' => $r->comment,
            ])->values(),
            'date' => $day->toDateString(),
            'sales' => (int) $orders->sum('total_minor'),
            'orders' => $orders->count(),
            'average' => $orders->count() ? intdiv((int) $orders->sum('total_minor'), $orders->count()) : 0,
            'cancelled' => Order::query()->whereBetween('created_at', $range($day))->where('status', OrderStatus::Cancelled->value)->count(),
            'charges' => BillCalculator::combine($orders->pluck('charges')),
            'paid' => [
                'cash' => (int) $payments->where('method', 'cash')->sum('amount_minor'),
                'card' => (int) $payments->where('method', 'card')->sum('amount_minor'),
                'online' => (int) $payments->where('method', 'online')->sum('amount_minor'),
            ],
            'refunded' => (int) Payment::query()->where('status', 'Refunded')->whereBetween('refunded_at', $range($day))->sum('amount_minor'),
            'top' => $top->map(fn ($r) => ['name' => $r->name, 'qty' => (int) $r->qty, 'revenue' => (int) $r->revenue])->values(),
            'week' => collect(range(6, 0))->map(fn ($back) => [
                'date' => $day->subDays($back)->toDateString(),
                'sales' => (int) $sold($day->subDays($back))->sum('total_minor'),
            ])->values(),
        ]]);
    }

    /** Who did what: order moves and money, newest first. */
    public function activity(): JsonResponse
    {
        $logs = OrderStatusLog::query()->latest('id')->limit(100)->get();
        $payments = Payment::query()->whereIn('status', ['Paid', 'Refunded'])->latest('id')->limit(50)->get();
        $orders = Order::query()->whereIn('id', $logs->pluck('order_id'))->get()->keyBy('id');
        $names = User::query()->whereIn('id', $logs->pluck('user_id')->merge($payments->pluck('user_id'))->filter()->unique())->pluck('name', 'id');

        $events = $logs->map(fn ($l) => [
            'kind' => $l->to_status === 'Cancelled' ? 'cancel' : 'order',
            'who' => $names[$l->user_id] ?? 'Guest',
            'what' => $l->from_status === null ? 'placed an order' : "marked {$l->to_status}",
            'where' => trim('#'.($orders[$l->order_id]->number ?? '?').' · '.($orders[$l->order_id]->table_name ?? '')),
            'amount' => null,
            'at' => $l->created_at,
        ])->concat($payments->map(fn ($p) => [
            'kind' => $p->status === 'Refunded' ? 'refund' : 'payment',
            'who' => $names[$p->user_id] ?? 'Guest',
            'what' => $p->status === 'Refunded' ? 'payment refunded' : "paid by {$p->method}",
            'where' => $p->refund_reason ?? '',
            'amount' => $p->amount_minor,
            'at' => $p->refunded_at ?? $p->paid_at,
        ]));

        return response()->json(['data' => $events->sortByDesc('at')->take(100)
            ->map(fn ($e) => [...$e, 'at' => $e['at']->toIso8601String()])->values()]);
    }
}
