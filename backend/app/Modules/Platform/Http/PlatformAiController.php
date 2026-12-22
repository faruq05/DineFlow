<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\AiManagement;
use App\Modules\Platform\Audit;
use App\Modules\Platform\PlatformSettings;
use App\Modules\Platform\Vault;
use App\Support\Ai\AiClient;
use App\Support\Ai\CircuitBreaker;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** The platform's AI management page: providers, models, default and fallback. Keys are saved as credentials. */
class PlatformAiController extends Controller
{
    public function __construct(private AiClient $ai) {}

    public function show(): JsonResponse
    {
        $settings = [];
        foreach (array_keys(AiManagement::SETTINGS) as $key) {
            $settings[$key] = PlatformSettings::get($key);
        }
        $keys = [];
        foreach (AiManagement::PROVIDERS as $provider) {
            $row = DB::table('platform_credentials')->where('provider', $provider)->where('name', 'api_key')->first();
            $keys[$provider] = $row === null ? null : [
                'id' => (int) $row->id, 'hint' => $row->hint, 'updated_by' => $row->updated_by, 'updated_at' => substr((string) $row->updated_at, 0, 16),
            ];
        }

        return response()->json(['data' => [
            'settings' => $settings,
            'keys' => $keys,
            // What the running AI service reports about its own environment; null when it cannot be reached.
            'service' => $this->ai->status(),
            'vault_ready' => Vault::ready(),
            'production' => app()->isProduction(),
        ]]);
    }

    public function update(Request $request, CircuitBreaker $breaker): JsonResponse
    {
        $provider = ['present', 'nullable', 'in:gemini,groq'];
        $model = ['present', 'nullable', 'string', 'max:80', 'regex:#^[A-Za-z0-9._/-]+$#'];
        $data = $request->validate([
            'ai_provider' => $provider,
            'ai_fallback' => ['present', 'nullable', 'in:gemini,groq,none'],
            'ai_gemini_model' => $model,
            'ai_groq_model' => $model,
            'ai_strong_model' => $model,
        ]);
        if (array_filter($data) !== []) {
            $this->check($data);
        }
        foreach ($data as $key => $value) {
            PlatformSettings::set($key, $value === null ? null : (string) $value, $request->user()?->email);
        }
        $breaker->success(); // a changed setup deserves a fresh start
        Audit::record($request, 'ai_settings_updated', null, array_filter($data));

        return $this->show();
    }

    /**
     * Refuses a setup the service would not run: no key, a model off the free list, or itself as fallback.
     *
     * @param  array<string, ?string>  $data
     */
    private function check(array $data): void
    {
        $service = $this->ai->status();
        if ($service === null) {
            throw ValidationException::withMessages(['ai_provider' => ['The AI service is not reachable, so these choices cannot be checked. Start it and try again.']]);
        }
        $main = $data['ai_provider'] ?? $service['provider'];
        $hasKey = fn (string $p) => ($service['keys'][$p] ?? false)
            || DB::table('platform_credentials')->where('provider', $p)->where('name', 'api_key')->exists();
        $errors = [];
        foreach (['ai_provider' => $data['ai_provider'], 'ai_fallback' => $data['ai_fallback']] as $field => $p) {
            if ($p !== null && $p !== 'none' && ! $hasKey($p)) {
                $errors[$field] = ['Save an API key for this provider first.'];
            }
        }
        if ($data['ai_fallback'] === $main) {
            $errors['ai_fallback'] = ['The fallback must be a different provider from the main one.'];
        }
        if (! $service['allowPaid']) {
            foreach (['ai_gemini_model' => 'gemini', 'ai_groq_model' => 'groq', 'ai_strong_model' => $main] as $field => $p) {
                if ($data[$field] !== null && ! in_array($data[$field], $service['free'][$p] ?? [], true)) {
                    $errors[$field] = ['This model is not on the free list. Paid models are switched off on the server.'];
                }
            }
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }
}
