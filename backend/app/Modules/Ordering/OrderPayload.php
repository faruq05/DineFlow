<?php

namespace App\Modules\Ordering;

use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;

/** One JSON shape for staff and diner views. */
final class OrderPayload
{
    /** @return array<string, mixed> */
    public static function of(Order $o, bool $staff = false): array
    {
        $data = [
            'id' => $o->public_id,
            'number' => '#'.$o->number,
            'table' => $o->table_name,
            'status' => $o->status->value,
            'payment_status' => $o->payment_status,
            'currency' => $o->currency,
            'placed_at' => $o->created_at->toIso8601String(),
            'eta_minutes' => self::remaining($o),
            'cancel_reason' => $o->cancel_reason,
            'review' => $o->review ? ['rating' => $o->review->rating, 'comment' => $o->review->comment] : null,
            'timeline' => $o->statusLogs->map(fn ($l) => ['status' => $l->to_status, 'at' => $l->created_at->toIso8601String()])->values(),
            'totals' => [
                'subtotal' => (int) $o->subtotal_minor,
                ...($o->discount_minor ? ['discount' => (int) $o->discount_minor] : []),
                'charges' => $o->charges ?? [],
                'total' => (int) $o->total_minor,
            ],
            'items' => $o->items->map(fn (OrderItem $i) => [
                'id' => (int) $i->id,
                'name' => $i->name,
                'qty' => (int) $i->qty,
                'unit_price' => (int) $i->unit_price_minor,
                'choices' => $i->choices ?? [],
                'note' => $i->note,
                // Per dish: Pending, Preparing, Ready or Served, and how many units have reached each stage.
                'status' => ItemProgress::status($i),
                'progress' => ItemProgress::counts($i),
            ])->values(),
        ];
        if ($staff) {
            $data['customer'] = ['name' => $o->customer_name, 'phone' => $o->customer_phone];
        }

        return $data;
    }

    /** Minutes left, from the slowest dish's preparation time. Null when unknown or done. */
    private static function remaining(Order $o): ?int
    {
        if ($o->eta_minutes === null || ! in_array($o->status, [OrderStatus::New, OrderStatus::Accepted, OrderStatus::Preparing], true)) {
            return null;
        }

        return max(1, (int) $o->eta_minutes - (int) $o->created_at->diffInMinutes(now()));
    }
}
