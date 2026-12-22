<?php

use App\Models\User;
use App\Modules\Platform\Models\PlatformRole;
use App\Modules\Platform\PlatformSettings;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/** @param  list<string>|null  $permissions  null means Super admin */
function opsHeaders(?array $permissions = null, string $email = 'ops@dineflow.test'): array
{
    $password = 'Gen-'.bin2hex(random_bytes(12));
    $role = $permissions === null ? PlatformRole::superAdmin() : PlatformRole::query()->create(['name' => 'Role '.$email, 'permissions' => $permissions]);
    $user = new User(['name' => 'Ops', 'email' => $email, 'password' => $password]);
    $user->tenant_id = null;
    $user->role = 'platform_admin';
    $user->platform_role_id = $role->id;
    $user->save();
    $token = test()->postJson('/api/v1/platform/auth/login', ['email' => $email, 'password' => $password])->assertOk()->json('token');

    return ['Authorization' => 'Bearer '.$token];
}

it('sends test messages on all three channels, records them and masks the recipient', function () {
    $h = opsHeaders();

    foreach (['sms' => '01712345678', 'whatsapp' => '01812345678', 'email' => 'owner@cafe.test'] as $channel => $to) {
        $this->postJson('/api/v1/platform/messaging', ['channel' => $channel, 'recipient' => $to, 'subject' => 'Hello', 'body' => 'Your invoice is ready'], $h)
            ->assertCreated()->assertJsonPath('data.status', 'sent');
        $data = $this->getJson("/api/v1/platform/messaging?channel=$channel", $h)->assertOk()->json('data');
        expect($data['messages'][0]['recipient'])->not->toBe($to)
            ->and($data['messages'][0]['is_test'])->toBeTrue()
            ->and($data['channels'][$channel]['ready'])->toBeTrue();
    }
    expect(DB::table('platform_messages')->count())->toBe(3);
});

it('refuses a bad recipient and a provider that is not connected, without recording anything as sent', function () {
    $h = opsHeaders();

    $this->postJson('/api/v1/platform/messaging', ['channel' => 'sms', 'recipient' => 'not-a-number', 'body' => 'Hi'], $h)->assertJsonValidationErrors('recipient');
    PlatformSettings::set('sms_provider', 'gateway', null);
    $this->postJson('/api/v1/platform/messaging', ['channel' => 'sms', 'recipient' => '01712345678', 'body' => 'Hi'], $h)->assertJsonValidationErrors('channel');
    PlatformSettings::set('email_provider', 'smtp', null);
    $this->postJson('/api/v1/platform/messaging', ['channel' => 'email', 'recipient' => 'a@b.test', 'subject' => 'x', 'body' => 'Hi'], $h)->assertJsonValidationErrors('channel');
    expect(DB::table('platform_messages')->count())->toBe(0);
});

it('checks permissions for messaging and monitoring', function () {
    $viewer = opsHeaders(['messaging.view'], 'view@dineflow.test');
    $this->getJson('/api/v1/platform/messaging', $viewer)->assertOk();
    $this->postJson('/api/v1/platform/messaging', ['channel' => 'sms', 'recipient' => '01712345678', 'body' => 'Hi'], $viewer)->assertForbidden();
    $this->getJson('/api/v1/platform/monitoring', $viewer)->assertForbidden();
});

it('reports real health checks, readiness and errors without exposing secrets', function () {
    Http::fake(['*/health' => Http::response(['status' => 'ok'])]);
    PlatformSettings::set('scheduler_heartbeat', now()->toIso8601String(), 'scheduler');
    DB::table('failed_jobs')->insert(['uuid' => 'u1', 'connection' => 'redis', 'queue' => 'default', 'payload' => json_encode(['displayName' => 'SendThing']),
        'exception' => "RuntimeException: password=hunter2 was rejected\n#0 trace", 'failed_at' => now()]);
    $res = $this->getJson('/api/v1/platform/monitoring', opsHeaders())->assertOk();

    $checks = collect($res->json('data.checks'))->keyBy('key');
    expect($checks['database']['status'])->toBe('ok')
        ->and($checks['scheduler']['status'])->toBe('ok')
        ->and($checks['ai']['status'])->toBe('ok')
        ->and($checks['sms']['status'])->toBe('warn')
        ->and($res->json('data.errors.jobs.0.error'))->toBe('RuntimeException')
        ->and($res->getContent())->not->toContain('hunter2');
});

it('lists every credential slot and rejects names outside the slots', function () {
    config(['dineflow.credentials_key' => 'base64:'.base64_encode(str_repeat('k', 32))]);
    $h = opsHeaders();

    $slots = collect($this->getJson('/api/v1/platform/settings', $h)->assertOk()->json('data.slots'))->keyBy('provider');
    expect($slots->keys()->all())->toBe(['sslcommerz', 'sms', 'whatsapp', 'smtp', 'gemini', 'groq', 'openai', 'compatible'])
        ->and($slots['sms']['fields'][0]['filled'])->toBeFalse();

    $this->postJson('/api/v1/platform/credentials', ['provider' => 'sms', 'name' => 'nope', 'value' => 'x', 'is_test' => true], $h)->assertJsonValidationErrors('name');
    $this->postJson('/api/v1/platform/credentials', ['provider' => 'sms', 'name' => 'api_key', 'value' => 'abc-123456789012', 'is_test' => true], $h)
        ->assertOk()->assertJsonPath('data.slots.1.fields.1.filled', true);
});
