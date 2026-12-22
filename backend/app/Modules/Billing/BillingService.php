<?php

namespace App\Modules\Billing;

use App\Modules\Billing\Models\Payment;
use App\Modules\Marketing\Models\GuestContact;
use App\Modules\Operations\Models\ServiceRequest;
use App\Modules\Ordering\BillCalculator;
use App\Modules\Ordering\Models\CartLine;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderItem;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\Models\TableSession;
use App\Modules\Ordering\OrderPayload;
use App\Modules\Ordering\OrderStatus;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Idempotency\Idempotency;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/**
 * Every money change runs inside one transaction with the tenant row locked, so a
 * counter settle and a phone payment for the same orders can never both succeed.
 * Amounts always come from stored orders.
 */
class BillingService
{
    public const OWING = ['Unpaid', 'Pending', 'Failed'];

    public function __construct(private PaymentGateway $gateway, private TenantContext $context) {}

    /** Staff takes cash or card at the counter (or nothing is owed) and frees the table. */
    public function settle(string $sessionId, ?string $method, string $key, int $userId): ?Payment
    {
        return $this->locked(function () use ($sessionId, $method, $key, $userId) {
            $session = TableSession::query()->where('public_id', $sessionId)->firstOrFail();
            if ($existing = Idempotency::replay(Payment::query(), $key, fn (Payment $p) => $p->table_session_id === $session->id)) {
                return $existing;
            }
            abort_unless($session->status === 'open', 409, 'This table is already closed.');

            $orders = Order::query()->where('table_session_id', $session->id)
                ->where('status', '!=', OrderStatus::Cancelled->value)->get();
            // Money changes hands after the food does: serve or cancel what is still open first.
            abort_unless($this->allServed($session->id), 409, 'Serve or cancel the open orders before closing this table.');
            $owing = $orders->whereIn('payment_status', self::OWING);
            $amount = (int) $owing->sum('total_minor');

            $payment = null;
            if ($amount > 0) {
                abort_if($method === null, 422, 'Choose cash or card.');
                // A phone payment still waiting is now void: the counter took the money.
                Payment::query()->where('table_session_id', $session->id)->where('status', 'Pending')
                    ->update(['status' => 'Failed']);
                $payment = Payment::create([
                    'table_session_id' => $session->id,
                    'method' => $method,
                    'status' => 'Paid',
                    'amount_minor' => $amount,
                    'currency' => $this->context->get()->currency,
                    'idempotency_key' => $key,
                    'user_id' => $userId,
                    'paid_at' => now(),
                ]);
                Order::query()->whereKey($owing->modelKeys())->update(['payment_status' => 'Paid', 'payment_id' => $payment->id]);
            }

            foreach ($orders->where('status', OrderStatus::Served) as $order) {
                OrderStatusLog::create(['order_id' => $order->id, 'from_status' => 'Served', 'to_status' => 'Completed', 'user_id' => $userId]);
                $order->update(['status' => OrderStatus::Completed]);
            }
            $session->update(['status' => 'closed', 'closed_at' => now()]);
            $bill = $this->bill($session->id);
            $session->update(['bill_snapshot' => [
                'closed_at' => now()->toIso8601String(),
                'table' => $orders->first()?->table_name,
                'currency' => $this->context->get()->currency,
                'totals' => $bill['totals'],
                'lines' => OrderItem::query()->whereIn('order_id', $orders->pluck('id'))->orderBy('id')->get()
                    ->map(fn (OrderItem $i) => [
                        'order' => $orders->firstWhere('id', $i->order_id)?->number, 'name' => $i->name, 'qty' => $i->qty,
                        'unit_price' => (int) $i->unit_price_minor, 'choices' => $i->choices, 'note' => $i->note,
                    ])->all(),
                'payment' => $payment ? self::payload($payment) : null,
            ]]);
            // The visit ends here; follow-up days count from now.
            GuestContact::query()->whereIn('phone', $orders->pluck('customer_phone')->filter())->update(['last_visit_at' => now()]);
            // The next guests start clean.
            CartLine::query()->where('dining_table_id', $session->dining_table_id)->delete();
            ServiceRequest::query()->where('dining_table_id', $session->dining_table_id)->where('status', 'open')
                ->update(['status' => 'done', 'handled_by' => $userId]);

            return $payment;
        });
    }

    /** @return array<string, mixed> everything ordered at one sitting, with what is still to pay */
    public function bill(int $sessionId): array
    {
        $orders = Order::query()->with(['items', 'statusLogs', 'review'])->where('table_session_id', $sessionId)->orderBy('id')->get();
        $live = $orders->where('status', '!=', OrderStatus::Cancelled);
        $due = (int) $live->whereIn('payment_status', self::OWING)->sum('total_minor');

        // A settled table keeps the figures it was settled with.
        $settled = TableSession::query()->whereKey($sessionId)->value('bill_snapshot');

        return [
            'orders' => $orders->map(fn (Order $o) => OrderPayload::of($o))->values(),
            'totals' => $settled['totals'] ?? [
                'subtotal' => (int) $live->sum('subtotal_minor'),
                'discount' => (int) $live->sum('discount_minor'),
                'charges' => BillCalculator::combine($live->pluck('charges')),
                'total' => (int) $live->sum('total_minor'),
            ],
            'due' => $due,
            // Payment opens once nothing is waiting or cooking.
            'can_pay' => $due > 0 && $this->allServed($sessionId),
        ];
    }

    /** One payment for the whole sitting: every order not yet paid. */
    public function startOnline(Order $order, string $key, string $returnUrl): Payment
    {
        // An earlier checkout may have been paid without us hearing: ask before opening another.
        $open = Payment::query()->where('table_session_id', $order->table_session_id)->where('method', 'online')->where('status', 'Pending')->first();
        if ($open && ! $this->gateway->isTest()) {
            $this->confirm($open, []);
        }

        return $this->locked(function () use ($order, $key, $returnUrl) {
            $order->refresh();
            $owing = Order::query()->where('table_session_id', $order->table_session_id)
                ->where('status', '!=', OrderStatus::Cancelled->value)->whereIn('payment_status', self::OWING)->get();
            $amount = (int) $owing->sum('total_minor');
            $same = fn (Payment $p) => $p->table_session_id === $order->table_session_id && $p->amount_minor === $amount;
            if ($existing = Idempotency::replay(Payment::query(), $key, $same)) {
                return $existing;
            }
            abort_if($amount === 0, 409, 'This bill is already paid.');
            abort_unless($this->allServed($order->table_session_id), 409, 'You can pay once everything has been served.');

            Payment::query()->where('table_session_id', $order->table_session_id)->where('status', 'Pending')->update(['status' => 'Failed']);
            $payment = Payment::create([
                'table_session_id' => $order->table_session_id,
                'method' => 'online',
                'status' => 'Pending',
                'amount_minor' => $amount,
                'currency' => $order->currency,
                'idempotency_key' => $key,
            ]);
            $started = $this->gateway->start($payment, $returnUrl);
            $payment->update([
                'provider_ref' => $started['ref'], 'redirect_url' => $started['url'],
                'return_url' => $started['url'] === null ? null : Crypt::encryptString($returnUrl),
            ]);
            Order::query()->whereKey($owing->modelKeys())->update(['payment_status' => 'Pending', 'payment_id' => $payment->id]);

            return $payment;
        });
    }

    /** @param array<string, mixed> $callback */
    public function confirmOnline(Order $order, string $paymentId, array $callback): Payment
    {
        return $this->locked(function () use ($order, $paymentId, $callback) {
            $order->refresh();
            $payment = Payment::query()->where('public_id', $paymentId)->first();
            abort_unless($payment && $payment->table_session_id === $order->table_session_id, 404);

            return $this->apply($payment, $callback);
        });
    }

    /** The provider's own notice or return: no order, only our payment. */
    public function confirm(Payment $payment, array $callback): Payment
    {
        return $this->locked(function () use ($payment, $callback) {
            $payment->refresh();

            return $this->apply($payment, $callback);
        });
    }

    /** @param array<string, mixed> $callback */
    private function apply(Payment $payment, array $callback): Payment
    {
        if (in_array($payment->status, ['Paid', 'Refunded'], true)) {
            return $payment;
        }
        // A real provider may report money for a payment we gave up on (the counter took over): record it, so it can be
        // seen and refunded. The test gateway only ever finishes an open one.
        abort_unless($payment->status === 'Pending' || ! $this->gateway->isTest(), 409, 'This payment is no longer open.');

        $state = $this->gateway->verify($payment, $callback);
        if ($state === 'paid') {
            $payment->fill(['status' => 'Paid', 'paid_at' => now()])->save();
            Order::query()->where('table_session_id', $payment->table_session_id)->whereIn('payment_status', self::OWING)
                ->where('status', '!=', OrderStatus::Cancelled->value)->where('payment_id', $payment->id)
                ->update(['payment_status' => 'Paid']);
        } elseif ($state === 'failed' && $payment->status === 'Pending') {
            $payment->update(['status' => 'Failed']);
            Order::query()->where('payment_id', $payment->id)->update(['payment_status' => 'Failed']);
        }

        return $payment;
    }

    private function allServed(int $sessionId): bool
    {
        return ! Order::query()->where('table_session_id', $sessionId)
            ->whereNotIn('status', [OrderStatus::Served->value, OrderStatus::Completed->value, OrderStatus::Cancelled->value])->exists();
    }

    public function refund(string $paymentId, string $reason): Payment
    {
        return $this->locked(function () use ($paymentId, $reason) {
            $payment = Payment::query()->where('public_id', $paymentId)->firstOrFail();
            abort_unless($payment->status === 'Paid', 409, 'Only a paid payment can be refunded.');
            if ($payment->method === 'online') {
                $this->gateway->refund($payment);
            }
            $payment->update(['status' => 'Refunded', 'refunded_at' => now(), 'refund_reason' => $reason]);
            Order::query()->where('payment_id', $payment->id)->update(['payment_status' => 'Refunded']);

            return $payment;
        });
    }

    /** @return array<string, mixed> */
    public static function payload(Payment $p): array
    {
        return [
            'id' => $p->public_id,
            'method' => $p->method,
            'status' => $p->status,
            'amount' => $p->amount_minor,
            'currency' => $p->currency,
            'paid_at' => $p->paid_at?->toIso8601String(),
            'refund_reason' => $p->refund_reason,
        ];
    }

    private function locked(Closure $work): mixed
    {
        return DB::transaction(function () use ($work) {
            Tenant::query()->whereKey($this->context->requireId())->lockForUpdate()->first();

            return $work();
        });
    }
}
