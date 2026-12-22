<?php

namespace App\Modules\Platform;

use App\Modules\Platform\Models\AiModel;
use App\Support\Ai\AiOverrides;
use Illuminate\Contracts\Encryption\DecryptException;

/**
 * What the platform chose for the AI waiter: saved provider keys, the model registry and platform instructions. With an
 * empty registry the AI service's own environment decides. Keys are encrypted at rest and only sent to the AI service.
 */
class AiManagement implements AiOverrides
{
    public const KINDS = ['gemini', 'groq', 'openai', 'compatible'];

    public function current(): array
    {
        $route = AiModel::query()->where('enabled', true)->orderBy('priority')->orderBy('id')->get()
            ->map(fn (AiModel $m) => $this->entry($m))->all();
        $out = [
            'geminiApiKey' => $this->savedKey('gemini'),
            'groqApiKey' => $this->savedKey('groq'),
            'route' => $route,
            'instructions' => PlatformSettings::get('ai_instructions'),
        ];

        return array_filter($out, fn ($v) => $v !== '' && $v !== []);
    }

    public function disabled(): bool
    {
        return PlatformSettings::get('ai_enabled') === '0';
    }

    /** @return array<string, mixed> one registry entry as the AI service reads it */
    public function entry(AiModel $m): array
    {
        return array_filter([
            'kind' => $m->kind, 'model' => $m->model, 'role' => $m->role, 'baseUrl' => $m->base_url,
            'apiKey' => $this->savedKey($m->kind), 'timeoutMs' => $m->timeout_ms,
        ], fn ($v) => $v !== null && $v !== '');
    }

    private function savedKey(string $provider): string
    {
        try {
            return (string) CredentialSlots::value($provider, 'api_key');
        } catch (DecryptException) {
            return ''; // saved under an older PLATFORM_CREDENTIALS_KEY: the service falls back to its own key
        }
    }
}
