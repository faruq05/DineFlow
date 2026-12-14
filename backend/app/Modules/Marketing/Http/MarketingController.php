<?php

namespace App\Modules\Marketing\Http;

use App\Http\Controllers\Controller;
use App\Modules\Marketing\FollowUp;
use App\Modules\Marketing\Models\Coupon;
use App\Modules\Marketing\Models\GuestContact;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Coupons and the follow-up email, for the owner. */
class MarketingController extends Controller
{
    public function __construct(private TenantContext $context) {}

    public function index(): JsonResponse
    {
        return response()->json(['data' => [
            'follow_up' => FollowUp::settings($this->context->get()),
            'subscribers' => GuestContact::query()->whereNotNull('consent_at')->whereNotNull('email')->count(),
            'coupons' => Coupon::query()->latest('id')->limit(200)->get()->map(fn (Coupon $c) => $this->payload($c))->values(),
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'code' => ['nullable', 'string', 'regex:/^[A-Za-z0-9]{4,20}$/'],
            'kind' => ['required', 'in:percent,amount'],
            'value' => ['required', 'integer', 'min:1', 'max:100000000'],
            'expires_on' => ['required', 'date_format:Y-m-d'],
        ]);
        if ($data['kind'] === 'percent' && $data['value'] > 10000) {
            throw ValidationException::withMessages(['value' => ['A percentage cannot be more than 100.']]);
        }
        $expires = CarbonImmutable::parse($data['expires_on'], $this->context->get()->timezone)->endOfDay();
        if ($expires->isPast()) {
            throw ValidationException::withMessages(['expires_on' => ['Choose today or a later date.']]);
        }
        $code = strtoupper($data['code'] ?? Coupon::newCode());
        if (Coupon::query()->where('code', $code)->exists()) {
            throw ValidationException::withMessages(['code' => ['You already have a coupon with this code.']]);
        }
        $coupon = Coupon::create(['code' => $code, 'kind' => $data['kind'], 'value' => $data['value'], 'expires_at' => $expires->utc()]);

        return response()->json(['data' => $this->payload($coupon)], 201);
    }

    public function destroy(string $coupon): JsonResponse
    {
        $model = Coupon::query()->where('code', $coupon)->firstOrFail();
        abort_if($model->used_at !== null, 409, 'This coupon has been used, so it stays on record.');
        $model->delete();

        return response()->json(['ok' => true]);
    }

    public function updateFollowUp(Request $request): JsonResponse
    {
        $data = $request->validate([
            'enabled' => ['required', 'boolean'],
            'after_days' => ['required', 'integer', 'min:1', 'max:365'],
            'percent' => ['required', 'integer', 'min:1', 'max:100'],
            'valid_days' => ['required', 'integer', 'min:1', 'max:365'],
        ]);
        $tenant = $this->context->get();
        $tenant->settings = [...($tenant->settings ?? []), 'follow_up' => [
            'enabled' => (bool) $data['enabled'], 'after_days' => (int) $data['after_days'],
            'percent' => (int) $data['percent'], 'valid_days' => (int) $data['valid_days'],
        ]];
        $tenant->save();

        return response()->json(['data' => FollowUp::settings($tenant)]);
    }

    /** Sends whatever is due now, instead of waiting for the daily run. */
    public function sendNow(FollowUp $followUp): JsonResponse
    {
        return response()->json(['data' => ['sent' => $followUp->run($this->context->get())]]);
    }

    /** @return array<string, mixed> */
    private function payload(Coupon $c): array
    {
        return [
            'code' => $c->code, 'kind' => $c->kind, 'value' => $c->value, 'source' => $c->source,
            'expires_at' => $c->expires_at->toIso8601String(), 'used_at' => $c->used_at?->toIso8601String(),
            'status' => $c->used_at ? 'used' : ($c->expires_at->isPast() ? 'expired' : 'active'),
        ];
    }
}
