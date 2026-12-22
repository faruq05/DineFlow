<?php

namespace App\Modules\Platform;

use App\Support\Ai\AiOverrides;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\DB;

/**
 * Which AI providers and models DineFlow staff chose, and the provider keys they saved. Anything left empty stays as
 * the AI service's environment has it. Keys are encrypted at rest and only ever sent to the AI service.
 */
class AiManagement implements AiOverrides
{
    public const PROVIDERS = ['gemini', 'groq'];

    /** setting key => name the AI service knows it by */
    public const SETTINGS = [
        'ai_provider' => 'provider', 'ai_fallback' => 'fallback',
        'ai_gemini_model' => 'geminiModel', 'ai_groq_model' => 'groqModel', 'ai_strong_model' => 'strongModel',
    ];

    public function current(): array
    {
        $out = [];
        foreach (self::SETTINGS as $key => $as) {
            $out[$as] = PlatformSettings::get($key);
        }
        foreach (self::PROVIDERS as $provider) {
            $out[$provider.'ApiKey'] = $this->savedKey($provider);
        }

        return array_filter($out, fn (string $v) => $v !== '');
    }

    private function savedKey(string $provider): string
    {
        $payload = DB::table('platform_credentials')->where('provider', $provider)->where('name', 'api_key')->where('is_active', true)->value('payload');
        if ($payload === null || ! Vault::ready()) {
            return '';
        }
        try {
            return Vault::open((string) $payload);
        } catch (DecryptException) {
            return ''; // saved under an older PLATFORM_CREDENTIALS_KEY: the service falls back to its own key
        }
    }
}
