<?php

namespace App\Modules\PlatformFinance;

use App\Modules\PlatformFinance\Payments\Gateways;
use App\Modules\PlatformFinance\Payments\PaymentUnavailable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * Online payment of one invoice. An attempt is started here and finished here: a payment is recorded only after the gateway
 * itself says it was paid (never from a browser redirect), once per attempt, and the invoice is then settled as usual.
 * Test payments are recorded flagged `is_test` and are left out of cash.
 */
class PaymentFlow
{
    /** Starts, or returns the open attempt for, an invoice that still has a balance. */
    public function start(int $tenantId, string $invoicePublicId, ?string $actor, string $returnBase): stdClass
    {
        $invoice = DB::table('platform_invoices')->where('public_id', $invoicePublicId)->where('tenant_id', $tenantId)->first() ?? abort(404);
        $balance = (new Billing)->balance($invoice);
        if ($invoice->status === 'void' || $balance <= 0) {
            throw new PaymentUnavailable('This invoice has nothing left to pay.');
        }

        $gateway = Gateways::current();
        $open = DB::table('platform_payment_attempts')->where('invoice_id', $invoice->id)->where('status', 'initiated')->where('provider', $gateway->name())->first();
        if ($open !== null && (int) $open->amount_minor === $balance) {
            return $open;
        }

        $publicId = (string) Str::ulid();
        $reference = 'DF-'.$publicId;
        $checkoutUrl = $gateway->initiate($reference, $balance, Billing::currency(), $returnBase.'?pay='.$publicId);
        DB::table('platform_payment_attempts')->insert([
            'public_id' => $publicId, 'invoice_id' => $invoice->id, 'tenant_id' => $tenantId, 'provider' => $gateway->name(), 'is_test' => $gateway->isTest(),
            'amount_minor' => $balance, 'currency' => Billing::currency(), 'status' => 'initiated', 'reference' => $reference, 'checkout_url' => $checkoutUrl,
            'created_by' => $actor, 'created_at' => now(), 'updated_at' => now(),
        ]);

        return DB::table('platform_payment_attempts')->where('public_id', $publicId)->first() ?? abort(500);
    }

    /** Asks the gateway what happened and, when it was paid, records the payment exactly once. */
    public function complete(string $publicId, int $tenantId): stdClass
    {
        return DB::transaction(function () use ($publicId, $tenantId) {
            $attempt = DB::table('platform_payment_attempts')->where('public_id', $publicId)->where('tenant_id', $tenantId)->lockForUpdate()->first() ?? abort(404);
            if ($attempt->status !== 'initiated') {
                return $attempt;
            }

            $outcome = Gateways::named($attempt->provider)->verify($attempt);
            if ($outcome === 'failed') {
                DB::table('platform_payment_attempts')->where('id', $attempt->id)->update(['status' => 'failed', 'updated_at' => now()]);
            } elseif ($outcome === 'paid') {
                $this->record($attempt);
            }

            return DB::table('platform_payment_attempts')->where('id', $attempt->id)->first() ?? abort(500);
        });
    }

    private function record(stdClass $attempt): void
    {
        $invoice = DB::table('platform_invoices')->where('id', $attempt->invoice_id)->lockForUpdate()->first() ?? abort(404);
        $amount = min((int) $attempt->amount_minor, (new Billing)->balance($invoice));
        if ($amount <= 0) {
            DB::table('platform_payment_attempts')->where('id', $attempt->id)->update(['status' => 'failed', 'updated_at' => now()]);

            return;
        }

        $paymentId = DB::table('platform_payments')->insertGetId([
            'public_id' => (string) Str::ulid(), 'invoice_id' => $attempt->invoice_id, 'tenant_id' => $attempt->tenant_id, 'account_id' => null,
            'amount_minor' => $amount, 'currency' => $attempt->currency, 'method' => 'gateway', 'reference' => $attempt->reference,
            'received_at' => now(), 'recorded_by' => 'online:'.$attempt->provider, 'is_test' => (bool) $attempt->is_test,
        ]);
        DB::table('platform_payment_attempts')->where('id', $attempt->id)->update(['status' => 'paid', 'payment_id' => $paymentId, 'updated_at' => now()]);
        (new Billing)->settle((int) $attempt->invoice_id, 'online:'.$attempt->provider);
    }
}
