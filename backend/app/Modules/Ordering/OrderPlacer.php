<?php

namespace App\Modules\Ordering;

use App\Modules\Ordering\Models\CartLine;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\Models\TableSession;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Support\Facades\DB;

/**
 * Creates an unpaid order. Idempotent per (tenant, key).
 * The tenant row is locked for the transaction, which serialises order numbers,
 * the one-open-session-per-table rule and concurrent duplicate submits.
 */
class OrderPlacer
{
    public function __construct(private CartPricer $pricer) {}

    /**
     * @param  array{name: string, phone: string, lines: list<array<string, mixed>>, cart_line_ids?: list<string>}  $data
     * @param  ?int  $staffId  set when a waiter takes the order
     * @return array{order: Order, replayed: bool}
     */
    public function place(Tenant $tenant, DiningTable $table, string $key, array $data, ?int $staffId = null): array
    {
        $hash = hash('sha256', json_encode([$table->id, $data['phone'], $data['lines']]));

        return DB::transaction(function () use ($tenant, $table, $key, $data, $hash, $staffId) {
            Tenant::query()->whereKey($tenant->id)->lockForUpdate()->first();

            if ($existing = Order::query()->where('idempotency_key', $key)->first()) {
                abort_if($existing->request_hash !== $hash, 409, 'This order key was already used for a different order.');

                return ['order' => $existing, 'replayed' => true];
            }

            // Shared cart: if a tablemate already ordered or removed these lines, stop.
            $cartIds = array_values(array_unique($data['cart_line_ids'] ?? []));
            $cart = CartLine::query()->where('dining_table_id', $table->id)->whereIn('public_id', $cartIds);
            abort_if($cartIds !== [] && (clone $cart)->count() !== count($cartIds), 409, 'The table cart changed. Please check it and try again.');

            $lines = $this->pricer->price($data['lines']);
            $subtotal = array_sum(array_map(fn ($l) => $l['unit'] * $l['qty'], $lines));
            $totals = BillCalculator::totals($subtotal, $tenant->currency, $tenant->serviceChargeBps(), $tenant->taxBps(), $tenant->dutyBps());
            $prep = max(array_map(fn ($l) => (int) $l['item']->prep_minutes, $lines));

            $session = TableSession::query()->where('dining_table_id', $table->id)->where('status', 'open')->first()
                ?? TableSession::create(['dining_table_id' => $table->id, 'status' => 'open']);

            $order = Order::create([
                'table_session_id' => $session->id,
                'dining_table_id' => $table->id,
                'table_name' => $table->name,
                'number' => max(1000, (int) Order::query()->max('number')) + 1,
                'customer_name' => $data['name'],
                'customer_phone' => $data['phone'],
                'status' => OrderStatus::New,
                'payment_status' => 'Unpaid',
                'currency' => $tenant->currency,
                'subtotal_minor' => $totals['subtotal'],
                'service_charge_minor' => $totals['service_charge'],
                'duty_minor' => $totals['duty'],
                'tax_minor' => $totals['tax'],
                'total_minor' => $totals['total'],
                'service_charge_bps' => $tenant->serviceChargeBps(),
                'duty_bps' => $tenant->dutyBps(),
                'tax_bps' => $tenant->taxBps(),
                'eta_minutes' => $prep ?: null,
                'placed_by_user_id' => $staffId,
                'idempotency_key' => $key,
                'request_hash' => $hash,
            ]);

            foreach ($lines as $line) {
                OrderItem::create([
                    'order_id' => $order->id,
                    'menu_item_id' => $line['item']->id,
                    'name' => $line['item']->name_en,
                    'unit_price_minor' => $line['unit'],
                    'qty' => $line['qty'],
                    'choices' => $line['choices'],
                    'note' => $line['note'],
                ]);
            }
            OrderStatusLog::create(['order_id' => $order->id, 'from_status' => null, 'to_status' => OrderStatus::New->value, 'user_id' => $staffId]);
            $cart->delete();

            return ['order' => $order, 'replayed' => false];
        });
    }

    /** Tracking token is derived, so replays return the same one and nothing extra is stored. */
    public static function trackToken(Order $order): string
    {
        return hash_hmac('sha256', 'track:'.$order->public_id, (string) config('app.key'));
    }
}
