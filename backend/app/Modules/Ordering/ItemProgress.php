<?php

namespace App\Modules\Ordering;

use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;
use App\Modules\Ordering\Models\OrderStatusLog;
use Illuminate\Support\Facades\DB;

/**
 * Per-dish kitchen progress. A dish's units move Pending -> Preparing -> Ready -> Served, one stage at a time, and each
 * counter is cumulative (units that reached that stage). The order's own status is worked out from its dishes; it is
 * never set by hand here. The bill does not change: totals still come from the order.
 */
final class ItemProgress
{
    /** How far an order has got, for "only moves forward". */
    private const RANK = ['Accepted' => 1, 'Preparing' => 2, 'Ready' => 3, 'Served' => 4];

    /** Stage of one dish as a whole: the furthest stage every unit has reached. */
    public static function status(OrderItem $item): string
    {
        $qty = (int) $item->qty;

        return match (true) {
            (int) $item->served_qty >= $qty => 'Served',
            (int) $item->ready_qty >= $qty => 'Ready',
            (int) $item->preparing_qty > 0 => 'Preparing',
            default => 'Pending',
        };
    }

    /** @return array{qty: int, preparing: int, ready: int, served: int} */
    public static function counts(OrderItem $item): array
    {
        return [
            'qty' => (int) $item->qty,
            'preparing' => (int) $item->preparing_qty,
            'ready' => (int) $item->ready_qty,
            'served' => (int) $item->served_qty,
        ];
    }

    /** Moves $count more units of one dish to $to, if the stage before has enough units. Caller holds the transaction. */
    public static function advance(Order $order, OrderItem $item, string $to, int $count, int $userId): void
    {
        abort_unless(in_array($order->status->value, array_keys(self::RANK), true), 409, 'This order cannot be cooked now.');

        $preparing = (int) $item->preparing_qty;
        $ready = (int) $item->ready_qty;
        $served = (int) $item->served_qty;
        $available = match ($to) {
            'preparing' => (int) $item->qty - $preparing,
            'ready' => $preparing - $ready,
            'served' => $ready - $served,
            default => 0,
        };
        abort_if($available < 1, 409, match ($to) {
            'preparing' => 'Every unit of this dish is already being cooked.',
            'ready' => 'No unit of this dish is ready to mark.',
            default => 'No ready unit of this dish is left to serve.',
        });
        abort_unless($count >= 1 && $count <= $available, 409, "Only {$available} can move to ".ucfirst($to).' now.');

        $column = $to.'_qty';
        $item->{$column} = (int) $item->{$column} + $count;
        $item->save();

        self::derive($order, $userId);
    }

    /** An order-level move (drag or button) also moves every dish on it, so the two views agree. */
    public static function cascade(Order $order, string $to): void
    {
        $columns = match ($to) {
            'Preparing' => ['preparing_qty' => DB::raw('qty')],
            'Ready' => ['preparing_qty' => DB::raw('qty'), 'ready_qty' => DB::raw('qty')],
            'Served' => ['preparing_qty' => DB::raw('qty'), 'ready_qty' => DB::raw('qty'), 'served_qty' => DB::raw('qty')],
            default => [],
        };
        if ($columns !== []) {
            OrderItem::query()->where('order_id', $order->id)->update($columns);
        }
    }

    /**
     * The order's status from its dishes: Served once all are served, Ready once all are ready, Preparing once any is
     * being cooked. Only ever moves forward and logs the change.
     */
    public static function derive(Order $order, int $userId): void
    {
        $items = OrderItem::query()->where('order_id', $order->id)->get();
        if ($items->isEmpty()) {
            return;
        }
        $target = match (true) {
            $items->every(fn (OrderItem $i) => (int) $i->served_qty >= (int) $i->qty) => 'Served',
            $items->every(fn (OrderItem $i) => (int) $i->ready_qty >= (int) $i->qty) => 'Ready',
            $items->contains(fn (OrderItem $i) => (int) $i->preparing_qty > 0) => 'Preparing',
            default => null,
        };
        $current = $order->status->value;
        if ($target === null || ! isset(self::RANK[$current]) || self::RANK[$target] <= self::RANK[$current]) {
            return;
        }

        OrderStatusLog::create(['order_id' => $order->id, 'from_status' => $current, 'to_status' => $target, 'user_id' => $userId]);
        $order->status = OrderStatus::from($target);
        $order->save();
    }
}
