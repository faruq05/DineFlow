<?php

namespace App\Modules\Ordering;

use App\Modules\Ordering\Models\Order;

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
            'totals' => [
                'subtotal' => (int) $o->subtotal_minor,
                'service_charge' => (int) $o->service_charge_minor,
                'tax' => (int) $o->tax_minor,
                'total' => (int) $o->total_minor,
            ],
            'items' => $o->items->map(fn ($i) => [
                'name' => $i->name,
                'qty' => (int) $i->qty,
                'unit_price' => (int) $i->unit_price_minor,
                'choices' => $i->choices ?? [],
                'note' => $i->note,
            ])->values(),
        ];
        if ($staff) {
            $data['customer'] = ['name' => $o->customer_name, 'phone' => $o->customer_phone];
        }

        return $data;
    }
}
