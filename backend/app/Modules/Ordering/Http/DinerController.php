<?php

namespace App\Modules\Ordering\Http;

use App\Http\Controllers\Controller;
use App\Modules\Billing\BillingService;
use App\Modules\Billing\DisabledPaymentGateway;
use App\Modules\Billing\PaymentGateway;
use App\Modules\Billing\Receipt;
use App\Modules\Customers\OtpService;
use App\Modules\Marketing\Coupons;
use App\Modules\Menu\PublicMenu;
use App\Modules\Operations\Models\ServiceRequest;
use App\Modules\Ordering\BillCalculator;
use App\Modules\Ordering\CartPricer;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\Models\OrderReview;
use App\Modules\Ordering\OrderPayload;
use App\Modules\Ordering\OrderPlacer;
use App\Modules\Ordering\OrderStatus;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Config\CustomerUrl;
use App\Support\Idempotency\Idempotency;
use App\Support\Mail\EmailProvider;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Throwable;

/** Public diner API under /api/v1/t/{token}. Tenant and table come from the token. */
class DinerController extends Controller
{
    private const PHONE = ['required', 'string', 'regex:/^01[3-9]\d{8}$/'];

    public function __construct(private TenantContext $context) {}

    public function show(Request $request, PaymentGateway $gateway): JsonResponse
    {
        $restaurant = $this->context->get();
        $table = $request->attributes->get('diningTable');

        return response()->json([
            'table' => ['name' => $table->name, 'area' => $table->area, 'capacity' => $table->capacity],
            'restaurant' => [
                'name' => $restaurant->name,
                'currency' => $restaurant->currency,
                'locale' => $restaurant->locale,
                'charges' => $restaurant->charges(),
                'theme' => $restaurant->theme(),
                ...$restaurant->profile(),
            ],
            'online_payments' => $restaurant->online_payments_enabled && ! $gateway instanceof DisabledPaymentGateway,
            'test_payments' => $gateway->isTest(),
            'otp_required' => $restaurant->otp_enabled,
        ]);
    }

    public function menu(PublicMenu $menu): JsonResponse
    {
        return response()->json(['categories' => $menu->categories($this->context->get())]);
    }

    /** Server-side price preview for the cart. */
    public function quote(Request $request, CartPricer $pricer): JsonResponse
    {
        $data = $request->validate(CartPricer::rules() + ['coupon' => ['nullable', 'string', 'max:20']]);
        $tenant = $this->context->get();
        $lines = $pricer->price($data['lines']);
        $subtotal = array_sum(array_map(fn ($l) => $l['unit'] * $l['qty'], $lines));

        return response()->json([
            'currency' => $tenant->currency,
            'lines' => array_map(fn ($l) => ['item_id' => $l['item']->public_id, 'qty' => $l['qty'], 'unit_price' => $l['unit']], $lines),
            'totals' => BillCalculator::totals($subtotal, $tenant->currency, $tenant->charges(),
                empty($data['coupon']) ? 0 : Coupons::find($data['coupon'])->discountOn($subtotal)),
        ]);
    }

    public function sendOtp(Request $request, OtpService $otp): JsonResponse
    {
        $this->requireOtpOn();
        $this->normalisePhone($request);
        $phone = $request->validate(['phone' => self::PHONE])['phone'];
        $code = $otp->send($phone);

        return response()->json(array_filter([
            'sent' => true,
            'mock_code' => $code, // only set by the mock driver; refused in production
        ], fn ($v) => $v !== null), 201);
    }

    /** Verifies the phone and records it on this guest, so the guest can place orders. */
    public function verifyOtp(Request $request, OtpService $otp): JsonResponse
    {
        $this->requireOtpOn();
        $this->normalisePhone($request);
        $data = $request->validate(['phone' => self::PHONE, 'code' => ['required', 'digits:6']]);
        $token = $otp->verify($data['phone'], $data['code']);

        $guest = $request->attributes->get('tableGuest');
        $guest->forceFill(['verified_phone' => $data['phone'], 'verified_at' => now()])->save();

        return response()->json(['verification_token' => $token]);
    }

    public function placeOrder(Request $request, OtpService $otp, OrderPlacer $placer): JsonResponse
    {
        $this->normalisePhone($request);
        $key = Idempotency::key($request);
        $otpOn = $this->context->get()->otp_enabled;
        // Items come from the guest's own cart lines (cart_line_ids), never from the body's `lines`.
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'phone' => self::PHONE,
            'verification_token' => [$otpOn ? 'required' : 'nullable', 'string', 'max:100'],
            'cart_line_ids' => ['required', 'array', 'min:1', 'max:40'],
            'cart_line_ids.*' => ['string', 'max:30'],
            'coupon' => ['nullable', 'string', 'max:20'],
            'email' => ['nullable', 'required_if_accepted:consent', 'email', 'max:160'],
            'consent' => ['sometimes', 'boolean'],
        ]);
        $guest = $request->attributes->get('tableGuest');
        if ($otpOn) {
            abort_unless(
                $guest->isVerifiedFor($data['phone']) && $otp->isVerified($data['phone'], $data['verification_token']),
                403,
                'Please verify your phone number first.',
            );
        } else {
            // With no code to slow them down, one table cannot flood the kitchen.
            abort_unless(
                RateLimiter::attempt('order-without-code:'.$request->attributes->get('diningTable')->id, 15, fn () => true, 600),
                429,
                'Too many orders from this table. Please ask a member of staff.',
            );
        }

        $result = $placer->place($this->context->get(), $request->attributes->get('diningTable'), $key, $data, null, $guest->id);

        return response()->json([
            'order' => OrderPayload::of($result['order']->load(['items', 'statusLogs', 'review'])),
            'track_token' => OrderPlacer::trackToken($result['order']),
        ], $result['replayed'] ? 200 : 201);
    }

    public function track(Request $request, string $token, string $order): JsonResponse
    {
        return response()->json(['order' => OrderPayload::of($this->tracked($request, $order))]);
    }

    /** The whole table's bill for the sitting this order belongs to. Also the order history and receipt. */
    public function bill(Request $request, BillingService $billing, string $token, string $order): JsonResponse
    {
        return response()->json(['bill' => $billing->bill($this->tracked($request, $order)->table_session_id)]);
    }

    /** Starts a phone payment for everything the table still owes. It is not paid until confirmed server-side. */
    public function pay(Request $request, BillingService $billing, string $token, string $order): JsonResponse
    {
        $this->requireOnlinePayments();
        $model = $this->tracked($request, $order);
        $payment = $billing->startOnline($model, Idempotency::key($request), CustomerUrl::base($request).'/t/'.$token);

        return response()->json(['payment' => BillingService::payload($payment), 'redirect_url' => $payment->redirect_url], 201);
    }

    /** DineFlow switches the one-time code on or off for each restaurant. */
    private function requireOtpOn(): void
    {
        abort_unless($this->context->get()->otp_enabled, 404, 'A code is not needed here. Just place your order.');
    }

    /** DineFlow switches online payment on or off for each restaurant. */
    private function requireOnlinePayments(): void
    {
        abort_unless($this->context->get()->online_payments_enabled, 404, 'Online payment is not available. Please pay at the restaurant.');
    }

    /** Stands in for the provider's callback while only the test gateway exists. */
    public function confirmPayment(Request $request, BillingService $billing, PaymentGateway $gateway, string $token, string $order, string $payment): JsonResponse
    {
        $this->requireOnlinePayments();
        abort_unless($gateway->isTest(), 404);
        $model = $this->tracked($request, $order);
        $callback = $request->validate(['outcome' => ['required', 'in:success,failure']]);
        $result = $billing->confirmOnline($model, $payment, $callback);

        return response()->json([
            'payment' => BillingService::payload($result),
            'order' => OrderPayload::of($model->refresh()->load(['items', 'statusLogs', 'review'])),
        ]);
    }

    /** A guest rates one served order, once. */
    /** Emails the settled table's receipt to an address the guest types. The address is not stored. */
    public function emailReceipt(Request $request, BillingService $billing, EmailProvider $mail, string $token, string $order): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:160']]);
        $model = $this->tracked($request, $order);
        $bill = $billing->bill($model->table_session_id);
        abort_unless($bill['due'] === 0 && $bill['totals']['total'] > 0, 409, 'The receipt can be emailed once the table has paid.');

        $tenant = Tenant::query()->whereKey($model->tenant_id)->firstOrFail();
        $receipt = Receipt::build($tenant, $bill, (string) $model->table_name, now()->setTimezone($tenant->timezone)->toDayDateTimeString());

        try {
            $mail->send($data['email'], $receipt['subject'], $receipt['text']);
        } catch (Throwable $e) {
            report($e);

            return response()->json(['message' => 'The receipt could not be sent. Please try again.'], 503);
        }

        return response()->json(['ok' => true]);
    }

    public function review(Request $request, string $token, string $order): JsonResponse
    {
        $data = $request->validate([
            'rating' => ['required', 'integer', 'between:1,5'],
            'comment' => ['nullable', 'string', 'max:1000'],
        ]);
        $id = $this->tracked($request, $order)->id;

        $model = DB::transaction(function () use ($id, $data) {
            $model = Order::query()->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_unless(in_array($model->status, [OrderStatus::Served, OrderStatus::Completed], true), 409, 'You can leave a review once your food is served.');
            abort_if($model->review()->exists(), 409, 'You have already reviewed this order.');
            OrderReview::create(['order_id' => $model->id, 'rating' => $data['rating'], 'comment' => $data['comment'] ?? null]);

            return $model;
        });

        return response()->json(['order' => OrderPayload::of($model->load(['items', 'statusLogs', 'review']))], 201);
    }

    /** "Call server" and "Bring the bill". Repeat taps do not pile up. */
    public function requestService(Request $request): JsonResponse
    {
        $data = $request->validate(['type' => ['required', 'in:call_server,bill']]);
        $table = $request->attributes->get('diningTable');
        ServiceRequest::query()->firstOrCreate(['dining_table_id' => $table->id, 'type' => $data['type'], 'status' => 'open']);

        return response()->json(['ok' => true], 201);
    }

    private function tracked(Request $request, string $order): Order
    {
        $model = Order::query()->where('public_id', $order)
            ->where('dining_table_id', $request->attributes->get('diningTable')->id)
            ->with(['items', 'statusLogs', 'review'])->first();
        abort_unless($model && hash_equals(OrderPlacer::trackToken($model), (string) $request->header('X-Track-Token')), 404);

        return $model;
    }

    private function normalisePhone(Request $request): void
    {
        $p = preg_replace('/[\s-]/', '', (string) $request->input('phone'));
        $request->merge(['phone' => preg_replace('/^\+?88(?=01)/', '', $p)]);
    }
}
