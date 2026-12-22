<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\Platform\CredentialSlots;
use App\Modules\Platform\PlatformSettings;
use App\Modules\Platform\Vault;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** Platform settings and provider credentials. Secrets are encrypted at rest and never returned: only a short hint is shown. */
class PlatformSettingsController extends Controller
{
    public function show(): JsonResponse
    {
        $values = PlatformSettings::all();
        $labels = array_map(fn (array $d) => $d['label'], PlatformSettings::definitions());

        return response()->json(['data' => [
            'settings' => $values,
            'labels' => $labels,
            'credentials' => DB::table('platform_credentials')->orderBy('provider')->orderBy('name')->get()->map(fn (stdClass $c) => $this->row($c))->all(),
            'slots' => $this->slots(),
            'vault_ready' => Vault::ready(),
            'production' => app()->isProduction(),
        ]]);
    }

    public function update(Request $request): JsonResponse
    {
        $rules = [];
        foreach (PlatformSettings::definitions() as $key => $def) {
            $rules[$key] = array_merge(['sometimes'], $def['rule']);
        }
        $data = $request->validate($rules);
        if (app()->isProduction()) {
            foreach (['payment_provider', 'sms_provider', 'whatsapp_provider', 'email_provider'] as $key) {
                if (($data[$key] ?? null) === 'mock') {
                    throw ValidationException::withMessages([$key => ['Test providers are not allowed in production.']]);
                }
            }
        }
        foreach ($data as $key => $value) {
            PlatformSettings::set($key, $value === null ? null : (string) $value, $request->user()?->email);
        }
        Audit::record($request, 'platform_settings_updated', null, ['keys' => array_keys($data)]);

        return $this->show();
    }

    /** Saves or replaces one secret. The value is encrypted before it is stored. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'provider' => ['required', 'string', 'alpha_dash', 'max:30'],
            'name' => ['required', 'string', 'alpha_dash', 'max:60'],
            'value' => ['required', 'string', 'max:2000'],
            'is_test' => ['required', 'boolean'],
        ]);
        if (! isset(CredentialSlots::catalog()[$data['provider']]['fields'][$data['name']])) {
            throw ValidationException::withMessages(['name' => ['There is no such credential slot.']]);
        }
        if (! Vault::ready()) {
            throw ValidationException::withMessages(['value' => ['PLATFORM_CREDENTIALS_KEY is not set on the server, so secrets cannot be stored yet.']]);
        }
        if (! $data['is_test'] && ! app()->isProduction()) {
            throw ValidationException::withMessages(['is_test' => ['Live credentials can only be saved on the production server.']]);
        }

        DB::table('platform_credentials')->updateOrInsert(['provider' => $data['provider'], 'name' => $data['name']], [
            'payload' => Vault::seal($data['value']), 'hint' => Vault::hint($data['value']), 'is_test' => $data['is_test'], 'is_active' => true,
            'updated_by' => $request->user()?->email, 'updated_at' => now(), 'created_at' => now(),
        ]);
        Audit::record($request, 'credential_saved', null, ['provider' => $data['provider'], 'name' => $data['name'], 'test' => $data['is_test']]);

        return $this->show();
    }

    public function destroy(Request $request, string $credential): JsonResponse
    {
        $row = DB::table('platform_credentials')->where('id', (int) $credential)->first() ?? abort(404);
        DB::table('platform_credentials')->where('id', $row->id)->delete();
        Audit::record($request, 'credential_removed', null, ['provider' => $row->provider, 'name' => $row->name]);

        return $this->show();
    }

    /** Every slot, filled or not, so staff can see what is still missing. @return list<array<string, mixed>> */
    private function slots(): array
    {
        $saved = DB::table('platform_credentials')->get(['id', 'provider', 'name', 'hint', 'is_test'])->keyBy(fn (stdClass $c) => $c->provider.'.'.$c->name);
        $out = [];
        foreach (CredentialSlots::catalog() as $provider => $group) {
            $fields = [];
            foreach ($group['fields'] as $name => $label) {
                $row = $saved->get($provider.'.'.$name);
                $fields[] = ['name' => $name, 'label' => $label, 'filled' => $row !== null, 'id' => $row === null ? null : (int) $row->id,
                    'hint' => $row?->hint, 'is_test' => $row === null ? null : (bool) $row->is_test];
            }
            $out[] = ['provider' => $provider, 'label' => $group['label'], 'fields' => $fields];
        }

        return $out;
    }

    /** @return array<string, mixed> */
    private function row(stdClass $c): array
    {
        return [
            'id' => (int) $c->id, 'provider' => $c->provider, 'name' => $c->name, 'hint' => $c->hint,
            'is_test' => (bool) $c->is_test, 'is_active' => (bool) $c->is_active,
            'updated_by' => $c->updated_by, 'updated_at' => substr((string) $c->updated_at, 0, 16),
        ];
    }
}
