<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\AiManagement;
use App\Modules\Platform\Audit;
use App\Modules\Platform\Models\AiModel;
use App\Modules\Platform\PlatformSettings;
use App\Modules\Platform\Vault;
use App\Support\Ai\AiClient;
use App\Support\Ai\CircuitBreaker;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** AI management: the model registry, provider keys, platform instructions and how the models are doing. */
class PlatformAiController extends Controller
{
    public function __construct(private AiClient $ai, private CircuitBreaker $breaker) {}

    public function show(): JsonResponse
    {
        $keys = [];
        foreach (AiManagement::KINDS as $kind) {
            $row = DB::table('platform_credentials')->where('provider', $kind)->where('name', 'api_key')->first();
            $keys[$kind] = $row === null ? null : ['id' => (int) $row->id, 'hint' => $row->hint, 'updated_at' => substr((string) $row->updated_at, 0, 16)];
        }
        $usage = DB::table('assistant_usage')->where('created_at', '>=', now()->subDays(30))->whereNotNull('model')->groupBy('provider', 'model')
            ->selectRaw("provider, model, count(*) as calls, sum(case when status <> 'ok' then 1 else 0 end) as failures, avg(latency_ms) as latency_ms, sum(input_tokens + output_tokens) as tokens")
            ->orderByDesc('calls')->get()->map(fn ($r) => [
                'provider' => $r->provider, 'model' => $r->model, 'calls' => (int) $r->calls, 'failures' => (int) $r->failures,
                'latency_ms' => (int) round((float) $r->latency_ms), 'tokens' => (int) $r->tokens,
            ])->all();

        return response()->json(['data' => [
            'models' => AiModel::query()->orderBy('role')->orderBy('priority')->orderBy('id')->get()->all(),
            'keys' => $keys,
            'enabled' => PlatformSettings::get('ai_enabled') !== '0',
            'instructions' => PlatformSettings::get('ai_instructions'),
            // What the running AI service reports about its own environment; null when it cannot be reached.
            'service' => $this->ai->status(),
            'usage' => $usage,
            'vault_ready' => Vault::ready(),
        ]]);
    }

    public function settings(Request $request): JsonResponse
    {
        $data = $request->validate(['enabled' => ['required', 'boolean'], 'instructions' => ['present', 'nullable', 'string', 'max:2000']]);
        $by = $request->user()?->email;
        PlatformSettings::set('ai_enabled', $data['enabled'] ? '1' : '0', $by);
        PlatformSettings::set('ai_instructions', $data['instructions'], $by);
        Audit::record($request, 'ai_settings_updated', null, ['enabled' => (bool) $data['enabled']]);

        return $this->show();
    }

    public function store(Request $request): JsonResponse
    {
        return $this->save($request, new AiModel, 'ai_model_added');
    }

    public function update(Request $request, string $model): JsonResponse
    {
        return $this->save($request, AiModel::query()->findOrFail((int) $model), 'ai_model_updated');
    }

    public function destroy(Request $request, string $model): JsonResponse
    {
        $row = AiModel::query()->findOrFail((int) $model);
        DB::transaction(function () use ($row) {
            $row->delete();
            $this->keepAFallback();
        });
        Audit::record($request, 'ai_model_removed', null, ['model' => $row->model]);
        $this->breaker->success();

        return $this->show();
    }

    public function test(Request $request, string $model, AiManagement $management): JsonResponse
    {
        $row = AiModel::query()->findOrFail((int) $model);
        $result = $this->ai->test($management->entry($row));
        Audit::record($request, 'ai_model_tested', null, ['model' => $row->model, 'ok' => $result['ok']]);

        return response()->json(['data' => $result]);
    }

    public function saveKey(Request $request, string $kind): JsonResponse
    {
        abort_unless(in_array($kind, AiManagement::KINDS, true), 404);
        $data = $request->validate(['value' => ['required', 'string', 'max:2000']]);
        if (! Vault::ready()) {
            throw ValidationException::withMessages(['value' => ['PLATFORM_CREDENTIALS_KEY is not set on the server, so secrets cannot be stored yet.']]);
        }
        DB::table('platform_credentials')->updateOrInsert(['provider' => $kind, 'name' => 'api_key'], [
            'payload' => Vault::seal($data['value']), 'hint' => Vault::hint($data['value']), 'is_test' => ! app()->isProduction(), 'is_active' => true,
            'updated_by' => $request->user()?->email, 'updated_at' => now(), 'created_at' => now(),
        ]);
        Audit::record($request, 'credential_saved', null, ['provider' => $kind, 'name' => 'api_key']);
        $this->breaker->success();

        return $this->show();
    }

    public function removeKey(Request $request, string $kind): JsonResponse
    {
        abort_unless(in_array($kind, AiManagement::KINDS, true), 404);
        DB::table('platform_credentials')->where('provider', $kind)->where('name', 'api_key')->delete();
        Audit::record($request, 'credential_removed', null, ['provider' => $kind, 'name' => 'api_key']);

        return $this->show();
    }

    private function save(Request $request, AiModel $row, string $action): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'kind' => ['required', 'in:'.implode(',', AiManagement::KINDS)],
            'model' => ['required', 'string', 'max:120', 'regex:#^[A-Za-z0-9._:/-]+$#'],
            'base_url' => ['nullable', 'required_if:kind,compatible', 'url:http,https', 'max:300'],
            'role' => ['required', 'in:primary,fallback,strong'],
            'priority' => ['required', 'integer', 'min:1', 'max:99'],
            'timeout_ms' => ['nullable', 'integer', 'min:1000', 'max:60000'],
            'enabled' => ['required', 'boolean'],
        ]);
        // Only a server of your own takes an address: keys for the named services never go anywhere else.
        $data['base_url'] = $data['kind'] === 'compatible' ? $data['base_url'] : null;
        $this->refusePaid($data);
        DB::transaction(function () use ($row, $data) {
            $row->fill($data)->save();
            $this->keepAFallback();
        });
        Audit::record($request, $action, null, ['model' => $row->model, 'kind' => $row->kind, 'role' => $row->role, 'enabled' => $row->enabled]);
        $this->breaker->success(); // a changed setup deserves a fresh start

        return $this->show();
    }

    /** @param  array<string, mixed>  $data */
    private function refusePaid(array $data): void
    {
        $service = $this->ai->status();
        if ($service === null || $service['allowPaid'] || $data['kind'] === 'compatible') {
            return; // the AI service itself refuses paid models, whatever is saved here
        }
        if ($data['kind'] === 'openai') {
            throw ValidationException::withMessages(['kind' => ['OpenAI models cost money and paid models are switched off on the server.']]);
        }
        if (! in_array($data['model'], $service['free'][$data['kind']] ?? [], true)) {
            throw ValidationException::withMessages(['model' => ['This model is not on the free list. Paid models are switched off on the server.']]);
        }
    }

    /** A server of your own can go down, so an enabled one in front must have an enabled API model behind it. */
    private function keepAFallback(): void
    {
        $on = AiModel::query()->where('enabled', true)->get();
        if ($on->where('role', 'primary')->where('kind', 'compatible')->isNotEmpty() && $on->where('role', 'fallback')->where('kind', '!=', 'compatible')->isEmpty()) {
            throw ValidationException::withMessages(['role' => ['A self-hosted primary needs an enabled fallback from Gemini, Groq or OpenAI.']]);
        }
        if ($on->isNotEmpty() && $on->where('role', 'primary')->isEmpty()) {
            throw ValidationException::withMessages(['role' => ['Keep one enabled primary model, or disable them all to use the server settings.']]);
        }
    }
}
