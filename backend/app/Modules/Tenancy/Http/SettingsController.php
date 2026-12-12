<?php

namespace App\Modules\Tenancy\Http;

use App\Http\Controllers\Controller;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Per-restaurant customisation kept as data: name, currency, locale, charges and theme. */
class SettingsController extends Controller
{
    public function __construct(private TenantContext $context) {}

    public function show(): JsonResponse
    {
        return response()->json(['data' => $this->payload($this->context->get())]);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'currency' => ['sometimes', 'string', 'regex:/^[A-Z]{3}$/'],
            'locale' => ['sometimes', 'in:en,bn'],
            'timezone' => ['sometimes', 'timezone'],
            'service_charge_bps' => ['sometimes', 'integer', 'min:0', 'max:5000'],
            'tax_bps' => ['sometimes', 'integer', 'min:0', 'max:5000'],
            'duty_bps' => ['sometimes', 'integer', 'min:0', 'max:5000'],
            'branch' => ['sometimes', 'nullable', 'string', 'max:80'],
            'address' => ['sometimes', 'nullable', 'string', 'max:160'],
            'hours' => ['sometimes', 'nullable', 'string', 'max:80'],
            'tagline' => ['sometimes', 'nullable', 'string', 'max:120'],
            'theme' => ['sometimes', 'nullable', 'array', fn ($a, $v, $fail) => strlen(json_encode($v)) > 8000 ? $fail('Theme is too large.') : null],
        ]);

        $tenant = $this->context->get();
        $settings = $tenant->settings ?? [];
        foreach (['service_charge_bps', 'tax_bps', 'duty_bps', 'theme', ...Tenant::PROFILE] as $key) {
            if (array_key_exists($key, $data)) {
                $settings[$key] = $data[$key];
            }
        }
        $tenant->fill(array_intersect_key($data, array_flip(['name', 'currency', 'locale', 'timezone'])));
        $tenant->settings = $settings;
        $tenant->save();

        return response()->json(['data' => $this->payload($tenant)]);
    }

    /** @return array<string, mixed> */
    private function payload(Tenant $t): array
    {
        return [
            'name' => $t->name,
            'currency' => $t->currency,
            'locale' => $t->locale,
            'timezone' => $t->timezone,
            'service_charge_bps' => $t->serviceChargeBps(),
            'tax_bps' => $t->taxBps(),
            'duty_bps' => $t->dutyBps(),
            'theme' => $t->theme(),
            ...$t->profile(),
        ];
    }
}
