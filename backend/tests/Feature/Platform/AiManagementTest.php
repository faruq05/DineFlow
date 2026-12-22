<?php

use App\Support\Ai\AiClient;
use App\Support\Ai\AiOverrides;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    config(['ai.enabled' => true, 'ai.secret' => str_repeat('s', 32), 'ai.url' => 'http://ai.test', 'dineflow.credentials_key' => 'base64:'.base64_encode(str_repeat('k', 32))]);
    Http::swap(new Factory);
    Http::fake([
        'ai.test/internal/ai/test' => Http::response(['ok' => true, 'latencyMs' => 12, 'reply' => 'OK']),
        'ai.test/*' => Http::response([
            'provider' => 'gemini', 'fallback' => 'groq', 'models' => ['gemini' => 'g-free', 'groq' => 'q-free'], 'strongModel' => null,
            'free' => ['gemini' => ['g-free'], 'groq' => ['q-free']], 'allowPaid' => false, 'keys' => ['gemini' => true, 'groq' => false],
        ]),
    ]);
});

function aiEntry(array $over = []): array
{
    return $over + ['name' => 'Main', 'kind' => 'gemini', 'model' => 'g-free', 'base_url' => null, 'role' => 'primary', 'priority' => 1, 'timeout_ms' => null, 'enabled' => true];
}

it('registers a self-hosted model with an API fallback, sends the route and never returns a key', function () {
    $h = platformHeaders();
    $this->putJson('/api/v1/platform/ai/keys/gemini', ['value' => 'AIza_testvalue_123456'], $h)->assertOk()->assertJsonPath('data.keys.gemini.hint', '3456');
    $own = aiEntry(['name' => 'Ours', 'kind' => 'compatible', 'model' => 'llama', 'base_url' => 'http://gpu.local:8000/v1']);

    $this->postJson('/api/v1/platform/ai/models', $own, $h)->assertUnprocessable()->assertJsonValidationErrors('role');
    $this->postJson('/api/v1/platform/ai/models', aiEntry(['role' => 'fallback']), $h)->assertUnprocessable(); // a fallback with no primary
    $this->postJson('/api/v1/platform/ai/models', aiEntry(), $h)->assertOk();
    $first = DB::table('ai_models')->value('id');
    $this->postJson('/api/v1/platform/ai/models', aiEntry(['name' => 'Backup', 'role' => 'fallback']), $h)->assertOk();
    $res = $this->putJson("/api/v1/platform/ai/models/{$first}", $own, $h)->assertOk();

    expect($res->getContent())->not->toContain('AIza_testvalue')
        ->and(DB::table('ai_models')->count())->toBe(2);
    $sent = app(AiOverrides::class)->current();
    expect(array_column($sent['route'], 'kind'))->toEqualCanonicalizing(['compatible', 'gemini'])
        ->and(collect($sent['route'])->firstWhere('kind', 'gemini')['apiKey'])->toBe('AIza_testvalue_123456')
        ->and(collect($sent['route'])->firstWhere('kind', 'compatible'))->not->toHaveKey('apiKey');
    expect(DB::table('platform_audit_logs')->where('action', 'ai_model_added')->count())->toBe(2);

    // The API model behind a self-hosted primary cannot be removed.
    $backup = DB::table('ai_models')->where('role', 'fallback')->value('id');
    $this->deleteJson("/api/v1/platform/ai/models/{$backup}", [], $h)->assertUnprocessable();
    expect(DB::table('ai_models')->count())->toBe(2);
});

it('refuses paid models, tests a model and can switch the AI waiter off everywhere', function () {
    $h = platformHeaders();
    $this->postJson('/api/v1/platform/ai/models', aiEntry(['kind' => 'openai', 'model' => 'gpt-x']), $h)->assertUnprocessable()->assertJsonValidationErrors('kind');
    $this->postJson('/api/v1/platform/ai/models', aiEntry(['model' => 'g-paid']), $h)->assertUnprocessable()->assertJsonValidationErrors('model');
    $this->postJson('/api/v1/platform/ai/models', aiEntry(), $h)->assertOk();
    $id = DB::table('ai_models')->value('id');
    $this->postJson("/api/v1/platform/ai/models/{$id}/test", [], $h)->assertOk()->assertJsonPath('data.ok', true);

    $this->putJson('/api/v1/platform/ai/settings', ['enabled' => false, 'instructions' => 'Be brief.'], $h)->assertOk()->assertJsonPath('data.enabled', false);
    expect(app(AiClient::class)->turn(['message' => 'hi']))->toBe(['ok' => false, 'kind' => 'unavailable'])
        ->and(app(AiOverrides::class)->current()['instructions'])->toBe('Be brief.');
});

it('sends nothing extra to the AI service until something is chosen', function () {
    expect(app(AiOverrides::class)->current())->toBe([]);
});

it('is only for staff whose role may manage AI', function () {
    $this->getJson('/api/v1/platform/ai')->assertUnauthorized();
    $this->getJson('/api/v1/platform/ai', staffWith(['settings.manage']))->assertForbidden();
    $this->getJson('/api/v1/platform/ai', staffWith(['ai.manage'], 'ai@dineflow.test'))->assertOk();
});
