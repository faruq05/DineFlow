<?php

namespace App\Modules\Ordering\Http;

use App\Http\Controllers\Controller;
use App\Modules\Customers\OtpService;
use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Ordering\BillCalculator;
use App\Modules\Ordering\CartPricer;
use App\Modules\Ordering\Models\Order;
use App\Modules\Ordering\OrderPayload;
use App\Modules\Ordering\OrderPlacer;
use App\Support\Storage\FileStorageProvider;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Public diner API under /api/v1/t/{token}. Tenant and table come from the token. */
class DinerController extends Controller
{
    private const PHONE = ['required', 'string', 'regex:/^01[3-9]\d{8}$/'];

    public function __construct(private TenantContext $context) {}

    public function show(Request $request): JsonResponse
    {
        $restaurant = $this->context->get();

        return response()->json([
            'table' => ['name' => $request->attributes->get('diningTable')->name],
            'restaurant' => [
                'name' => $restaurant->name,
                'currency' => $restaurant->currency,
                'locale' => $restaurant->locale,
                'service_charge_bps' => $restaurant->serviceChargeBps(),
                'tax_bps' => $restaurant->taxBps(),
                'theme' => $restaurant->theme(),
            ],
        ]);
    }

    public function menu(FileStorageProvider $storage): JsonResponse
    {
        $categories = MenuCategory::query()->where('is_active', true)->orderBy('sort_order')->orderBy('id')
            ->with(['items' => fn ($q) => $q->orderBy('sort_order')->orderBy('id')])->get();

        return response()->json(['categories' => $categories->map(fn ($c) => [
            'name' => $c->name_en,
            'name_bn' => $c->name_bn,
            'items' => $c->items->map(fn ($i) => [
                'id' => $i->public_id,
                'name' => $i->name_en,
                'name_bn' => $i->name_bn,
                'description' => $i->description_en ?? '',
                'price' => $i->price_minor,
                'available' => $i->is_available,
                'emoji' => $i->emoji,
                'tags' => $i->tags ?? [],
                'options' => $i->options ?? [],
                'image_url' => $i->image_path ? $storage->url($i->image_path) : null,
            ])->values(),
        ])->values()]);
    }

    /** Server-side price preview for the cart. */
    public function quote(Request $request, CartPricer $pricer): JsonResponse
    {
        $data = $request->validate(CartPricer::rules());
        $tenant = $this->context->get();
        $lines = $pricer->price($data['lines']);
        $subtotal = array_sum(array_map(fn ($l) => $l['unit'] * $l['qty'], $lines));

        return response()->json([
            'currency' => $tenant->currency,
            'lines' => array_map(fn ($l) => ['item_id' => $l['item']->public_id, 'qty' => $l['qty'], 'unit_price' => $l['unit']], $lines),
            'totals' => BillCalculator::totals($subtotal, $tenant->currency, $tenant->serviceChargeBps(), $tenant->taxBps()),
        ]);
    }

    public function sendOtp(Request $request, OtpService $otp): JsonResponse
    {
        $this->normalisePhone($request);
        $phone = $request->validate(['phone' => self::PHONE])['phone'];
        $code = $otp->send($phone);

        return response()->json(array_filter([
            'sent' => true,
            'mock_code' => $code, // only set by the mock driver; refused in production
        ], fn ($v) => $v !== null), 201);
    }

    public function verifyOtp(Request $request, OtpService $otp): JsonResponse
    {
        $this->normalisePhone($request);
        $data = $request->validate(['phone' => self::PHONE, 'code' => ['required', 'digits:6']]);

        return response()->json(['verification_token' => $otp->verify($data['phone'], $data['code'])]);
    }

    public function placeOrder(Request $request, OtpService $otp, OrderPlacer $placer): JsonResponse
    {
        $this->normalisePhone($request);
        $key = (string) $request->header('Idempotency-Key');
        abort_unless(preg_match('/^[A-Za-z0-9_-]{8,100}$/', $key) === 1, 422, 'Idempotency-Key header is required.');
        $data = $request->validate(CartPricer::rules() + [
            'name' => ['required', 'string', 'max:80'],
            'phone' => self::PHONE,
            'verification_token' => ['required', 'string', 'max:100'],
        ]);
        abort_unless($otp->isVerified($data['phone'], $data['verification_token']), 403, 'Please verify your phone number first.');

        $result = $placer->place($this->context->get(), $request->attributes->get('diningTable'), $key, $data);

        return response()->json([
            'order' => OrderPayload::of($result['order']->load('items')),
            'track_token' => OrderPlacer::trackToken($result['order']),
        ], $result['replayed'] ? 200 : 201);
    }

    public function track(Request $request, string $token, string $order): JsonResponse
    {
        $model = Order::query()->where('public_id', $order)->with('items')->first();
        abort_unless($model && hash_equals(OrderPlacer::trackToken($model), (string) $request->header('X-Track-Token')), 404);

        return response()->json(['order' => OrderPayload::of($model)]);
    }

    private function normalisePhone(Request $request): void
    {
        $p = preg_replace('/[\s-]/', '', (string) $request->input('phone'));
        $request->merge(['phone' => preg_replace('/^\+?88(?=01)/', '', $p)]);
    }
}
