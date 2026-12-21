<?php

namespace App\Modules\Support\Http;

use App\Http\Controllers\Controller;
use App\Modules\PlatformFinance\PaymentFlow;
use App\Modules\PlatformFinance\Payments\PaymentUnavailable;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * A restaurant owner paying a DineFlow invoice online. The page only starts a payment and asks whether it was paid:
 * the answer always comes from the gateway through PaymentFlow, never from what the browser says.
 */
class OnlinePaymentController extends Controller
{
    public function __construct(private TenantContext $context, private PaymentFlow $flow) {}

    public function start(Request $request, string $invoice): JsonResponse
    {
        try {
            $attempt = $this->flow->start($this->context->requireId(), $invoice, $request->user()?->email, rtrim((string) config('dineflow.dashboard_url'), '/').'/help/subscription');
        } catch (PaymentUnavailable $e) {
            throw ValidationException::withMessages(['invoice' => [$e->getMessage()]]);
        }

        return response()->json(['data' => $this->row($attempt)], 201);
    }

    public function show(string $attempt): JsonResponse
    {
        return response()->json(['data' => $this->row($this->find($attempt))]);
    }

    /** Asks the gateway what happened and records the payment when it was paid. */
    public function check(string $attempt): JsonResponse
    {
        try {
            $row = $this->flow->complete($attempt, $this->context->requireId());
        } catch (PaymentUnavailable $e) {
            throw ValidationException::withMessages(['payment' => [$e->getMessage()]]);
        }

        return response()->json(['data' => $this->row($row)]);
    }

    /** The test screen's Pay and Fail buttons. Only the mock gateway has them, and never in production. */
    public function mock(Request $request, string $attempt): JsonResponse
    {
        $data = $request->validate(['outcome' => ['required', 'in:paid,failed']]);
        $row = $this->find($attempt);
        if ($row->provider !== 'mock' || app()->isProduction() || $row->status !== 'initiated') {
            throw ValidationException::withMessages(['outcome' => ['This payment cannot be changed.']]);
        }
        DB::table('platform_payment_attempts')->where('id', $row->id)->update(['gateway_state' => $data['outcome'], 'updated_at' => now()]);

        return response()->json(['data' => $this->row($this->find($attempt))]);
    }

    private function find(string $publicId): stdClass
    {
        return DB::table('platform_payment_attempts')->where('public_id', $publicId)->where('tenant_id', $this->context->requireId())->first() ?? abort(404);
    }

    /** @return array<string, mixed> */
    private function row(stdClass $a): array
    {
        $number = DB::table('platform_invoices')->where('id', $a->invoice_id)->value('number');

        return [
            'id' => $a->public_id, 'invoice_number' => $number, 'amount_minor' => (int) $a->amount_minor, 'currency' => $a->currency,
            'status' => $a->status, 'provider' => $a->provider, 'is_test' => (bool) $a->is_test, 'checkout_url' => $a->checkout_url,
        ];
    }
}
