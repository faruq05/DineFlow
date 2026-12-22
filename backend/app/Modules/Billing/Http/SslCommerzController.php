<?php

namespace App\Modules\Billing\Http;

use App\Http\Controllers\Controller;
use App\Modules\Billing\BillingService;
use App\Modules\Billing\Models\Payment;
use App\Modules\Billing\Models\PaymentAccount;
use App\Modules\Billing\SslCommerzPaymentGateway;
use App\Modules\PlatformFinance\PaymentFlow;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

/**
 * Where SSLCommerz sends the payer back and posts its notices. Public, so nothing posted here is believed: the payment is
 * looked up by our own reference and SSLCommerz is asked what happened.
 */
class SslCommerzController extends Controller
{
    public function __construct(private readonly TenantContext $context, private readonly PaymentFlow $platform) {}

    public function back(Request $request): RedirectResponse
    {
        $tranId = (string) $request->input('tran_id');
        $home = rtrim((string) config('dineflow.customer_url'), '/');

        if ($attempt = $this->attempt($tranId)) {
            rescue(fn () => $this->platform->complete($attempt->public_id, (int) $attempt->tenant_id));

            return redirect()->away(rtrim((string) config('dineflow.dashboard_url'), '/').'/help/subscription?pay='.$attempt->public_id, 303);
        }

        $url = $this->within($tranId, function (Payment $payment) use ($request) {
            if ($account = PaymentAccount::current()) {
                rescue(fn () => $this->billing($account)->confirm($payment, $request->only('val_id')));
            }
            try {
                return $payment->return_url ? Crypt::decryptString($payment->return_url) : null;
            } catch (DecryptException) {
                return null;
            }
        });

        return redirect()->away($url ?? $home, 303);
    }

    public function ipn(Request $request): Response
    {
        $tranId = (string) $request->input('tran_id');
        if ($attempt = $this->attempt($tranId)) {
            // PaymentFlow asks SSLCommerz itself, so an unsigned or forged notice changes nothing.
            $this->platform->complete($attempt->public_id, (int) $attempt->tenant_id);

            return response('', 200);
        }

        $done = $this->within($tranId, function (Payment $payment) use ($request) {
            $account = PaymentAccount::current();
            abort_unless($account !== null && $account->client()->signed($request->post()), 403);
            $this->billing($account)->confirm($payment, $request->only('val_id'));

            return true;
        });
        abort_unless($done === true, 404);

        return response('', 200);
    }

    /** The store that opened the payment, even if the owner has since switched it off. */
    private function billing(PaymentAccount $account): BillingService
    {
        return new BillingService(new SslCommerzPaymentGateway($account), $this->context);
    }

    private function attempt(string $tranId): ?object
    {
        return str_starts_with($tranId, 'DF-') ? DB::table('platform_payment_attempts')->where('reference', $tranId)->where('provider', 'sslcommerz')->first() : null;
    }

    /** Runs the work as the restaurant the payment belongs to; null when there is no such payment. */
    private function within(string $tranId, callable $work): mixed
    {
        if (! str_starts_with($tranId, 'DFP-')) {
            return null;
        }
        $row = DB::table('payments')->where('provider_ref', $tranId)->first(['id', 'tenant_id']);

        return $row === null ? null : $this->context->runAs(Tenant::query()->findOrFail($row->tenant_id), fn () => $work(Payment::query()->findOrFail($row->id)));
    }
}
