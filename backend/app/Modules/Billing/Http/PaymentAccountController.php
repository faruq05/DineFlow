<?php

namespace App\Modules\Billing\Http;

use App\Http\Controllers\Controller;
use App\Modules\Billing\Models\PaymentAccount;
use App\Modules\Platform\Vault;
use App\Support\SslCommerz\SslCommerzFailed;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** The owner saves their SSLCommerz store. The password is write-only. */
class PaymentAccountController extends Controller
{
    public function show(): JsonResponse
    {
        $account = PaymentAccount::current();

        return response()->json(['data' => [
            'store_id' => $account?->store_id,
            'password_hint' => $account && Vault::ready() ? Vault::hint(Vault::open($account->store_password)) : null,
            'configured' => $account !== null,
            'is_sandbox' => $account->is_sandbox ?? true,
            'is_active' => $account->is_active ?? false,
            'available' => Vault::ready() && config('dineflow.drivers.payment') !== 'none',
            'enabled_by_platform' => (bool) app(TenantContext::class)->get()?->online_payments_enabled,
            'ipn_url' => rtrim((string) config('app.url'), '/').'/api/v1/webhooks/sslcommerz/ipn',
        ]]);
    }

    public function update(Request $request): JsonResponse
    {
        $account = PaymentAccount::current();
        $data = $request->validate([
            'store_id' => ['required', 'string', 'max:100'],
            'store_password' => [$account ? 'nullable' : 'required', 'string', 'max:200'],
            'is_sandbox' => ['required', 'boolean'],
            'is_active' => ['required', 'boolean'],
        ]);
        if (! Vault::ready()) {
            throw ValidationException::withMessages(['store_id' => ['Online payment is not set up on this server yet. Ask DineFlow support.']]);
        }
        $password = $data['store_password'] ?? null;
        unset($data['store_password']);
        ($account ?? new PaymentAccount)->fill($data + ($password ? ['store_password' => Vault::seal($password)] : []))->save();

        return $this->show();
    }

    public function destroy(): JsonResponse
    {
        PaymentAccount::current()?->delete();

        return $this->show();
    }

    public function test(): JsonResponse
    {
        $account = PaymentAccount::current();
        if (! $account || ! Vault::ready()) {
            throw ValidationException::withMessages(['store_id' => ['Save the store ID and password first.']]);
        }
        try {
            $ok = $account->client()->accepts();
            $message = $ok ? 'SSLCommerz accepted the store.' : 'SSLCommerz refused the store ID or password.';
        } catch (SslCommerzFailed $e) {
            [$ok, $message] = [false, $e->getMessage()];
        }

        return response()->json(['data' => ['ok' => $ok, 'message' => $message]]);
    }
}
