<?php

namespace App\Modules\Ordering;

use App\Modules\Marketing\Coupons;
use App\Modules\Marketing\Models\GuestContact;
use App\Modules\Ordering\Models\CartLine;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\Models\TableSession;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Idempotency\Idempotency;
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
     * @param  array{name: string, phone: string, lines?: list<array<string, mixed>>, cart_line_ids?: list<string>, coupon?: ?string, email?: ?string, consent?: bool}  $data
     * @param  ?int  $staffId  set when a waiter takes the order
     * @param  ?int  $guestId  set when a guest orders: the order is built only from that guest's own cart lines
     * @return array{order: Order, replayed: bool}
     */
    public function place(Tenant $tenant, DiningTable $table, string $key, array $data, ?int $staffId = null, ?int $guestId = null): array
    {
        $code = strtoupper(trim((string) ($data['coupon'] ?? '')));
        $hash = $guestId === null
            ? hash('sha256', json_encode([$table->id, $data['phone'], $data['lines'], ...($code ? [$code] : [])]))
            : hash('sha256', json_encode([$table->id, $data['phone'], $guestId, array_values(array_unique($data['cart_line_ids'] ?? [])), ...($code ? [$code] : [])]));

        return DB::transaction(function () use ($tenant, $table, $key, $data, $hash, $staffId, $guestId, $code) {
            Tenant::query()->whereKey($tenant->id)->lockForUpdate()->first();

            $existing = Idempotency::replay(Order::query(), $key, fn (Order $o) => $o->request_hash === $hash, 'This order key was already used for a different order.');
            if ($existing) {
                return ['order' => $existing, 'replayed' => true];
            }

            // Shared cart: if a tablemate already ordered or removed these lines, stop.
            $cartIds = array_values(array_unique($data['cart_line_ids'] ?? []));
            $cart = CartLine::query()->where('dining_table_id', $table->id)->whereIn('public_id', $cartIds);
            if ($guestId !== null) {
                // A guest orders only lines they own. The lines sent by the client are not trusted.
                $cart->where('guest_id', $guestId);
                $owned = (clone $cart)->get();
                abort_if($cartIds === [] || $owned->count() !== count($cartIds), 409, 'The table cart changed. Please check it and try again.');
                $data['lines'] = $owned->map(fn (CartLine $l) => [
                    'item_id' => $l->item_public_id, 'qty' => $l->qty, 'choices' => $l->choices ?? [], 'note' => $l->note,
                ])->values()->all();
            }
            abort_if($cartIds !== [] && (clone $cart)->count() !== count($cartIds), 409, 'The table cart changed. Please check it and try again.');

            $lines = $this->pricer->price($data['lines']);
            $subtotal = array_sum(array_map(fn ($l) => $l['unit'] * $l['qty'], $lines));
            // The tenant lock above also makes a coupon good for one order only.
            $coupon = $code ? Coupons::find($code) : null;
            $totals = BillCalculator::totals($subtotal, $tenant->currency, $tenant->charges(), $coupon?->discountOn($subtotal) ?? 0);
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
                'discount_minor' => $totals['discount'] ?? 0,
                'charges' => $totals['charges'],
                'total_minor' => $totals['total'],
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
            $coupon?->update(['used_order_id' => $order->id, 'used_at' => now()]);
            if ($staffId === null) {
                $this->remember($data);
            }

            return ['order' => $order, 'replayed' => false];
        });
    }

    /**
     * Keeps the guest for follow-up. The email is stored only with the consent box ticked;
     * leaving it unticked later changes nothing.
     *
     * @param  array<string, mixed>  $data
     */
    private function remember(array $data): void
    {
        $contact = GuestContact::query()->firstOrNew(['phone' => $data['phone']]);
        $contact->name = $data['name'];
        if (! empty($data['consent']) && ! empty($data['email'])) {
            $contact->fill(['email' => $data['email'], 'consent_at' => now()]);
        }
        $contact->last_visit_at = now();
        $contact->save();
    }

    /** Tracking token is derived, so replays return the same one and nothing extra is stored. */
    public static function trackToken(Order $order): string
    {
        return hash_hmac('sha256', 'track:'.$order->public_id, (string) config('app.key'));
    }
}
