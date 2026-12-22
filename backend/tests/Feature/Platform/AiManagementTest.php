<?php

use App\Support\Ai\AiOverrides;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    config(['ai.enabled' => true, 'ai.secret' => str_repeat('s', 32), 'ai.url' => 'http://ai.test', 'dineflow.credentials_key' => 'base64:'.base64_encode(str_repeat('k', 32))]);
});

function aiServiceReports(array $over = []): void
{
    Http::swap(new Factory);
    Http::fake(['ai.test/*' => Http::response($over + [
        'provider' => 'gemini', 'fallback' => 'groq', 'models' => ['gemini' => 'g-free', 'groq' => 'q-free'], 'strongModel' => null,
        'free' => ['gemini' => ['g-free', 'g-free-2'], 'groq' => ['q-free']], 'allowPaid' => false, 'keys' => ['gemini' => true, 'groq' => false],
    ])]);
}

function aiChoice(array $over = []): array
{
    return $over + ['ai_provider' => null, 'ai_fallback' => null, 'ai_gemini_model' => null, 'ai_groq_model' => null, 'ai_strong_model' => null];
}

it('saves a default, a fallback and a model once the provider has a key, and never returns the key', function () {
    $h = platformHeaders();
    aiServiceReports();
    $this->postJson('/api/v1/platform/credentials', ['provider' => 'groq', 'name' => 'api_key', 'value' => 'gsk_testvalue_123456', 'is_test' => true], $h)->assertOk();

    $res = $this->putJson('/api/v1/platform/ai', aiChoice(['ai_provider' => 'groq', 'ai_fallback' => 'gemini', 'ai_gemini_model' => 'g-free-2']), $h)->assertOk();

    expect($res->json('data.settings.ai_provider'))->toBe('groq')
        ->and($res->json('data.keys.groq.hint'))->toBe('3456')
        ->and($res->getContent())->not->toContain('gsk_testvalue');
    expect(app(AiOverrides::class)->current())->toBe(['provider' => 'groq', 'fallback' => 'gemini', 'geminiModel' => 'g-free-2', 'groqApiKey' => 'gsk_testvalue_123456']);
    expect(DB::table('platform_audit_logs')->where('action', 'ai_settings_updated')->exists())->toBeTrue();
});

it('refuses a provider without a key, a paid model and a fallback equal to the default', function () {
    $h = platformHeaders();
    aiServiceReports();

    $this->putJson('/api/v1/platform/ai', aiChoice(['ai_provider' => 'groq']), $h)->assertUnprocessable()->assertJsonValidationErrors('ai_provider');
    $this->putJson('/api/v1/platform/ai', aiChoice(['ai_gemini_model' => 'paid-model']), $h)->assertUnprocessable()->assertJsonValidationErrors('ai_gemini_model');
    $this->putJson('/api/v1/platform/ai', aiChoice(['ai_fallback' => 'gemini']), $h)->assertUnprocessable()->assertJsonValidationErrors('ai_fallback');
});

it('sends nothing extra to the AI service until something is chosen', function () {
    expect(app(AiOverrides::class)->current())->toBe([]);
});

it('keeps the AI page for staff who may manage settings', function () {
    $this->getJson('/api/v1/platform/ai')->assertUnauthorized();
});
