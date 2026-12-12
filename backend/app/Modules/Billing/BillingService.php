<?php

namespace App\Modules\Billing;

use App\Modules\Billing\Models\Payment;
use App\Modules\Operations\Models\ServiceRequest;
use App\Modules\Ordering\Models\CartLine;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderStatusLog;
use App\Modules\Ordering\Models\TableSession;
use App\Modules\Ordering\OrderStatus;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Closure;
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
            if ($existing = Payment::query()->where('idempotency_key', $key)->first()) {
                abort_if($existing->table_session_id !== $session->id, 409, 'This key was already used.');

                return $existing;
            }
            abort_unless($session->status === 'open', 409, 'This table is already closed.');

            $orders = Order::query()->where('table_session_id', $session->id)
                ->where('status', '!=', OrderStatus::Cancelled->value)->get();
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
            // The next guests start clean.
            CartLine::query()->where('dining_table_id', $session->dining_table_id)->delete();
            ServiceRequest::query()->where('dining_table_id', $session->dining_table_id)->where('status', 'open')
                ->update(['status' => 'done', 'handled_by' => $userId]);

            return $payment;
        });
    }

    public function startOnline(Order $order, string $key): Payment
    {
        return $this->locked(function () use ($order, $key) {
            $order->refresh();
            if ($existing = Payment::query()->where('idempotency_key', $key)->first()) {
                abort_if($existing->table_session_id !== $order->table_session_id || $existing->amount_minor !== (int) $order->total_minor, 409, 'This key was already used.');

                return $existing;
            }
            abort_if($order->status === OrderStatus::Cancelled, 409, 'This order was cancelled.');
            abort_unless(in_array($order->payment_status, self::OWING, true), 409, 'This order is already paid.');

            if ($order->payment_id) {
                Payment::query()->whereKey($order->payment_id)->where('status', 'Pending')->update(['status' => 'Failed']);
            }
            $payment = Payment::create([
                'table_session_id' => $order->table_session_id,
                'method' => 'online',
                'status' => 'Pending',
                'amount_minor' => (int) $order->total_minor,
                'currency' => $order->currency,
                'idempotency_key' => $key,
            ]);
            $payment->update(['provider_ref' => $this->gateway->start($payment)]);
            $order->update(['payment_status' => 'Pending', 'payment_id' => $payment->id]);

            return $payment;
        });
    }

    /** @param array<string, mixed> $callback */
    public function confirmOnline(Order $order, string $paymentId, array $callback): Payment
    {
        return $this->locked(function () use ($order, $paymentId, $callback) {
            $order->refresh();
            $payment = Payment::query()->where('public_id', $paymentId)->first();
            abort_unless($payment && $order->payment_id === $payment->id, 404);
            if ($payment->status === 'Paid') {
                return $payment;
            }
            abort_unless($payment->status === 'Pending', 409, 'This payment is no longer open.');

            $paid = $this->gateway->verify($payment, $callback);
            $payment->update(['status' => $paid ? 'Paid' : 'Failed', 'paid_at' => $paid ? now() : null]);
            $order->update(['payment_status' => $paid ? 'Paid' : 'Failed']);

            return $payment;
        });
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
