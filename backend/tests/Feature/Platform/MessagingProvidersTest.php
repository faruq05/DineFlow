<?php

use App\Modules\Platform\PlatformSettings;
use App\Support\Sms\SmsProvider;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;

beforeEach(function () {
    config(['dineflow.credentials_key' => 'base64:'.base64_encode(str_repeat('k', 32))]);
    Http::swap(new Factory);
});

function fillSlot(array $h, string $provider, string $name, string $value): void
{
    test()->postJson('/api/v1/platform/credentials', ['provider' => $provider, 'name' => $name, 'value' => $value, 'is_test' => true], $h)->assertOk();
}

it('refuses to send until the SMS gateway is filled in, then sends with the chosen field names', function () {
    $key = 'key-'.bin2hex(random_bytes(6));
    $h = opsHeaders();
    $this->patchJson('/api/v1/platform/settings', ['sms_provider' => 'gateway', 'sms_format' => 'form', 'sms_field_to' => 'msisdn'], $h)->assertOk();
    $send = ['channel' => 'sms', 'recipient' => '01712345678', 'body' => 'Hello'];
    $this->postJson('/api/v1/platform/messaging', $send, $h)->assertUnprocessable()->assertJsonValidationErrors('channel');

    fillSlot($h, 'sms', 'api_url', 'https://sms.test/send');
    fillSlot($h, 'sms', 'api_key', $key);
    Http::fake(['sms.test/*' => Http::response('OK')]);
    $this->postJson('/api/v1/platform/messaging', $send, $h)->assertCreated()->assertJsonPath('data.status', 'sent');
    Http::assertSent(fn (Request $r) => $r['msisdn'] === '01712345678' && $r['api_key'] === $key);

    // The guest code goes the same way, is not shown on screen, and its record holds no code.
    expect(app(SmsProvider::class)->isMock())->toBeFalse();
    app(SmsProvider::class)->send('01712345678', 'Your DineFlow code is 123456');
    expect(DB::table('platform_messages')->where('body', 'One-time code')->count())->toBe(1)
        ->and(DB::table('platform_messages')->where('body', 'like', '%123456%')->exists())->toBeFalse();
});

it('records a failed send without the key and tells the guest plainly', function () {
    $key = 'key-'.bin2hex(random_bytes(6));
    $h = opsHeaders();
    $this->patchJson('/api/v1/platform/settings', ['sms_provider' => 'gateway'], $h)->assertOk();
    fillSlot($h, 'sms', 'api_url', 'https://sms.test/send');
    fillSlot($h, 'sms', 'api_key', $key);
    Http::fake(['sms.test/*' => Http::response('no', 500)]);

    expect(fn () => app(SmsProvider::class)->send('01712345678', 'code'))->toThrow(ValidationException::class);
    expect(DB::table('platform_messages')->value('error'))->not->toContain($key);
});

it('sends a WhatsApp template and accepts only signed delivery updates', function () {
    $pw = 'pw-'.bin2hex(random_bytes(6));
    $key = 'key-'.bin2hex(random_bytes(6));
    $tok = 'tok-'.bin2hex(random_bytes(6));
    $appSecret = 'app-'.bin2hex(random_bytes(6));
    $verify = 'verify-'.bin2hex(random_bytes(6));
    $h = opsHeaders();
    $this->patchJson('/api/v1/platform/settings', ['whatsapp_provider' => 'cloud_api'], $h)->assertOk();
    $this->postJson('/api/v1/webhooks/whatsapp', [])->assertForbidden();
    foreach (['access_token' => $tok, 'phone_number_id' => '555', 'app_secret' => $appSecret, 'verify_token' => $verify] as $name => $value) {
        fillSlot($h, 'whatsapp', $name, $value);
    }
    Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'wamid.1']]])]);
    $this->postJson('/api/v1/platform/messaging', ['channel' => 'whatsapp', 'recipient' => '+8801712345678', 'template' => 'hello_world', 'language' => 'en_US'], $h)->assertCreated();
    Http::assertSent(fn (Request $r) => $r['template']['name'] === 'hello_world' && $r['to'] === '8801712345678');

    $this->get("/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token={$verify}&hub.challenge=42")->assertOk()->assertSee('42');
    $this->get('/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=42')->assertForbidden();

    $post = function (string $status, ?string $signature = null) use ($appSecret) {
        $body = json_encode(['entry' => [['changes' => [['value' => ['statuses' => [['id' => 'wamid.1', 'status' => $status]]]]]]]]);

        return $this->call('POST', '/api/v1/webhooks/whatsapp', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_X_HUB_SIGNATURE_256' => $signature ?? 'sha256='.hash_hmac('sha256', $body, $appSecret)], $body);
    };
    $post('read', 'sha256=bad')->assertForbidden();
    $post('read')->assertOk();
    $post('delivered')->assertOk(); // late and lower: ignored
    expect(DB::table('platform_messages')->value('status'))->toBe('read');
});

it('caps guest codes with the platform limit', function () {
    PlatformSettings::set('sms_per_restaurant_per_day', '1', null);
    $s = dinerSetup();

    $this->postJson("/api/v1/t/{$s['token']}/otp", ['phone' => '01712345678'])->assertSuccessful();
    $this->postJson("/api/v1/t/{$s['token']}/otp", ['phone' => '01812345678'])->assertUnprocessable()->assertJsonValidationErrors('phone');
});
