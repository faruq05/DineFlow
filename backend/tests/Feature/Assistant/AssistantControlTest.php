<?php

use App\Modules\Assistant\AiEnvelope;
use App\Modules\Assistant\Http\ConversationController;
use App\Modules\Assistant\Settings;
use App\Modules\Assistant\Tools;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

// The owner's control center: configuration, playground, history and permissions.

beforeEach(function () {
    config(['ai.enabled' => true, 'ai.secret' => str_repeat('s', 40), 'ai.url' => 'http://ai.test']);
    Cache::flush();
});

function aiSettings(array $change = []): array
{
    return array_merge(Settings::DEFAULTS, $change);
}

it('keeps drafts private until published, versions them and restores', function () {
    $a = dinerSetup('Restaurant A');
    $b = dinerSetup('Restaurant B');
    fakeAiReply();

    $this->putJson('/api/v1/dashboard/assistant/config/draft', aiSettings(['name' => 'Rafi', 'custom_instructions' => 'Be warm.']), $a['h'])
        ->assertOk()->assertJsonPath('draft.name', 'Rafi')->assertJsonPath('published.name', 'Chef AI')->assertJsonPath('published_version', null);
    $this->getJson("/api/v1/t/{$a['token']}/assistant")->assertOk()->assertJsonPath('name', 'Chef AI');

    $this->postJson('/api/v1/dashboard/assistant/config/publish', [], $a['h'])->assertOk()->assertJsonPath('published.name', 'Rafi')->assertJsonPath('published_version', 1)->assertJsonPath('draft', null);
    $this->getJson("/api/v1/t/{$a['token']}/assistant")->assertOk()->assertJsonPath('name', 'Rafi');
    // Restaurant B is untouched and cannot see any of it.
    $this->getJson("/api/v1/t/{$b['token']}/assistant")->assertOk()->assertJsonPath('name', 'Chef AI');
    $this->getJson('/api/v1/dashboard/assistant/config', $b['h'])->assertOk()->assertJsonPath('published_version', null)->assertJsonPath('draft', null);
    $this->getJson('/api/v1/dashboard/assistant/config/versions', $b['h'])->assertOk()->assertJsonCount(0, 'data');
    $this->postJson('/api/v1/dashboard/assistant/config/versions/1/restore', [], $b['h'])->assertStatus(404);
    $this->postJson('/api/v1/dashboard/assistant/config/publish', [], $b['h'])->assertStatus(422);

    $this->putJson('/api/v1/dashboard/assistant/config/draft', aiSettings(['name' => 'Second']), $a['h'])->assertOk();
    $this->postJson('/api/v1/dashboard/assistant/config/publish', [], $a['h'])->assertOk()->assertJsonPath('published_version', 2);
    $this->postJson('/api/v1/dashboard/assistant/config/versions/1/restore', [], $a['h'])->assertOk()->assertJsonPath('draft.name', 'Rafi')->assertJsonPath('published.name', 'Second');
    $this->getJson('/api/v1/dashboard/assistant/config/versions', $a['h'])->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.published_by', 'Owner');
});

it('refuses settings outside the allowed values', function () {
    $s = dinerSetup();
    $put = fn (array $c) => $this->putJson('/api/v1/dashboard/assistant/config/draft', $c, $s['h']);

    $put(aiSettings(['tone' => 'rude']))->assertStatus(422);
    $put(aiSettings(['custom_instructions' => str_repeat('a', 1501)]))->assertStatus(422);
    $put(aiSettings(['upsell' => 'always']))->assertStatus(422);
    $put(aiSettings())->assertOk();
});

it('is for the owner only', function () {
    $s = dinerSetup();
    $this->postJson('/api/v1/dashboard/staff', ['name' => 'W', 'email' => 'w'.uniqid().'@example.test', 'password' => 'correct-horse-9', 'role' => 'waiter'], $s['h'])->assertCreated();
    $email = DB::table('users')->where('role', 'waiter')->value('email');
    $waiter = ['Authorization' => 'Bearer '.$this->postJson('/api/v1/auth/login', ['email' => $email, 'password' => 'correct-horse-9'])->json('token')];

    foreach (['config', 'config/versions', 'usage', 'conversations'] as $path) {
        $this->getJson("/api/v1/dashboard/assistant/$path", $waiter)->assertStatus(403);
        $this->getJson("/api/v1/dashboard/assistant/$path")->assertStatus(401);
        $this->getJson("/api/v1/dashboard/assistant/$path", $s['h'])->assertOk();
    }
    $this->postJson('/api/v1/dashboard/assistant/playground/conversations', [], $waiter)->assertStatus(403);
});

it('tests the draft in the playground without touching any cart, table or order', function () {
    $s = dinerSetup();
    $this->putJson('/api/v1/dashboard/assistant/config/draft', aiSettings(['name' => 'Draft name']), $s['h'])->assertOk();
    $sent = null;
    Http::fake(['ai.test/*' => function ($request) use (&$sent, $s) {
        $sent = json_decode($request->body(), true);
        $scope = AiEnvelope::open($sent['envelope'], app(TenantContext::class));
        app(Tools::class)->run('propose_cart_change', ['items' => [['action' => 'add', 'item_id' => $s['tea'], 'qty' => 2]]], $scope);

        return Http::response(['text' => 'ok', 'toolCalls' => [['name' => 'propose_cart_change', 'ok' => true]], 'usage' => ['inputTokens' => 9]]);
    }]);
    $base = '/api/v1/dashboard/assistant/playground/conversations';
    $id = $this->postJson($base, [], $s['h'])->assertCreated()->json('id');

    $state = $this->postJson("$base/$id/messages", ['message' => 'two teas', 'config' => 'draft'], $s['h'])->assertOk();
    expect($sent['settings']['name'])->toBe('Draft name')
        ->and($state->json('messages.1.events.context.context.language'))->toBe('en')
        ->and($state->json('test_cart'))->toBe([]);
    $action = $state->json('messages.1.action.id');
    $this->postJson("$base/$id/actions/$action", ['decision' => 'confirm'], $s['h'])->assertOk()->assertJsonPath('test_cart.0.qty', 2);
    expect(DB::table('table_cart_lines')->count())->toBe(0)->and(DB::table('orders')->count())->toBe(0)
        ->and(DB::table('assistant_usage')->where('is_test', true)->count())->toBe(1);

    // Playground calls are not counted as guest traffic, and another restaurant cannot open the chat.
    $this->getJson('/api/v1/dashboard/assistant/usage', $s['h'])->assertOk()->assertJsonPath('today.turns', 0)->assertJsonPath('other_calls.playground.turns', 1);
    $other = dinerSetup('Restaurant B');
    $this->getJson("$base/$id", $other['h'])->assertStatus(404);
    $this->postJson("$base/$id/messages", ['message' => 'hi'], $other['h'])->assertStatus(404);
    $this->getJson('/api/v1/dashboard/assistant/conversations', $s['h'])->assertOk()->assertJsonCount(0, 'data');
});

it('shows guest chats to the owner without identity, logs each access and isolates restaurants', function () {
    $a = dinerSetup('Restaurant A');
    fakeAiReply('Noted.');
    $this->postJson("/api/v1/t/{$a['token']}/assistant/messages", ['message' => 'call me on 01712-345678 or a@b.com'], guestAt($a['token']))->assertOk();
    $b = dinerSetup('Restaurant B');
    $base = '/api/v1/dashboard/assistant/conversations';

    $id = $this->getJson($base, $a['h'])->assertOk()->assertJsonPath('retention_days', 30)->json('data.0.id');
    $text = $this->getJson("$base/$id", $a['h'])->assertOk()->json('data.0.text');
    expect($text)->toBe('call me on [number] or [email]');

    $this->getJson($base, $b['h'])->assertOk()->assertJsonCount(0, 'data');
    $this->getJson("$base/$id", $b['h'])->assertStatus(404);
    $this->deleteJson("$base/$id", [], $b['h'])->assertStatus(404);
    $this->deleteJson("$base/$id", [], $a['h'])->assertStatus(204);
    expect(DB::table('assistant_messages')->count())->toBe(0)
        ->and(DB::table('assistant_access_logs')->where('action', '!=', 'list')->pluck('action')->all())->toBe(['view', 'delete']);
});

it('keeps prices out of the blanking of numbers', function () {
    expect(ConversationController::anonymise('BDT 1,250.00 for table 4'))->toBe('BDT 1,250.00 for table 4');
});

it('answers unavailable when the owner switched the assistant off', function () {
    $s = dinerSetup();
    Http::fake();
    $this->putJson('/api/v1/dashboard/assistant/config/draft', aiSettings(['enabled' => false]), $s['h'])->assertOk();
    $this->postJson('/api/v1/dashboard/assistant/config/publish', [], $s['h'])->assertOk();

    $this->getJson("/api/v1/t/{$s['token']}/assistant")->assertOk()->assertJsonPath('enabled', false);
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'], guestAt($s['token']))->assertStatus(503);
    Http::assertNothingSent();
});
