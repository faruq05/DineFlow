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
            'charges' => ['sometimes', 'array', 'list', 'max:6'],
            'charges.*.name' => ['required', 'string', 'max:40', 'distinct:ignore_case'],
            'charges.*.rate_bps' => ['required', 'integer', 'min:0', 'max:5000'],
            'charges.*.on' => ['required', 'in:food,running'],
            'allergens' => ['sometimes', 'array', 'list', 'max:30'],
            'allergens.*.id' => ['required', 'string', 'regex:/\A[a-z0-9-]{1,40}\z/', 'distinct'],
            'allergens.*.name' => ['required', 'string', 'max:40', 'distinct:ignore_case'],
            'allergens.*.enabled' => ['required', 'boolean'],
            'branch' => ['sometimes', 'nullable', 'string', 'max:80'],
            'address' => ['sometimes', 'nullable', 'string', 'max:160'],
            'hours' => ['sometimes', 'nullable', 'string', 'max:80'],
            'tagline' => ['sometimes', 'nullable', 'string', 'max:120'],
            'tagline_bn' => ['sometimes', 'nullable', 'string', 'max:120'],
            'theme' => ['sometimes', 'nullable', 'array', fn ($a, $v, $fail) => strlen(json_encode($v)) > 8000 ? $fail('Theme is too large.') : null],
        ]);

        $tenant = $this->context->get();
        $settings = $tenant->settings ?? [];
        foreach (['theme', ...Tenant::PROFILE] as $key) {
            if (array_key_exists($key, $data)) {
                $settings[$key] = $data[$key];
            }
        }
        if (array_key_exists('charges', $data)) {
            $settings['charges'] = array_map(fn (array $c) => ['name' => trim($c['name']), 'rate_bps' => (int) $c['rate_bps'], 'on' => $c['on']], $data['charges']);
            unset($settings['service_charge_bps'], $settings['tax_bps'], $settings['duty_bps']);
        }
        if (array_key_exists('allergens', $data)) {
            $settings['allergens'] = array_map(fn (array $a) => ['id' => $a['id'], 'name' => trim($a['name']), 'enabled' => (bool) $a['enabled']], $data['allergens']);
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
            'charges' => $t->charges(),
            'allergens' => $t->allergens(),
            'theme' => $t->theme(),
            ...$t->profile(),
        ];
    }
}
