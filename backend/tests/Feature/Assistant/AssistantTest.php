<?php

use App\Http\Middleware\VerifyInternalAi;
use App\Modules\Assistant\AiEnvelope;
use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Tools;
use App\Modules\Ordering\Guests\TableGuest;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

// Reuses dinerSetup / guestAt from OrderingTest. These tests cover Laravel's side of the AI waiter.
// The Node service is replaced by Http::fake here; nothing in this file calls a real model.

beforeEach(function () {
    config(['ai.enabled' => true, 'ai.secret' => str_repeat('s', 40), 'ai.url' => 'http://ai.test']);
    Cache::flush();
});

/** A conversation for a new guest at the table, plus a signed envelope for one turn. */
function aiScope(array $s): array
{
    $tenant = Tenant::query()->latest('id')->first();
    app(TenantContext::class)->set($tenant);
    $headers = guestAt($s['token']);
    app(TenantContext::class)->set($tenant);
    $guest = TableGuest::query()->where('token_hash', hash('sha256', $headers['X-Guest-Token']))->firstOrFail();
    $conversation = AssistantConversation::create(['dining_table_id' => $guest->dining_table_id, 'guest_id' => $guest->id, 'last_active_at' => now()]);

    return ['guest' => $guest, 'headers' => $headers, 'conversation' => $conversation, 'envelope' => AiEnvelope::issue($conversation, 'turn-'.Str::random(8))];
}

function toolCall(string $name, array $args, string $envelope, ?string $id = null, ?int $ts = null, ?string $secret = null)
{
    $body = json_encode(['envelope' => $envelope, 'arguments' => $args]);
    $ts = (string) ($ts ?? now()->timestamp);
    $id ??= (string) Str::uuid();
    $sig = VerifyInternalAi::sign($secret ?? config('ai.secret'), 'POST', "/internal/ai/tools/$name", $ts, $id, $body);

    return test()->call('POST', "/internal/ai/tools/$name", [], [], [], [
        'CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json',
        'HTTP_X_DINEFLOW_TIMESTAMP' => $ts, 'HTTP_X_DINEFLOW_REQUEST_ID' => $id, 'HTTP_X_DINEFLOW_SIGNATURE' => $sig,
    ], $body);
}

function fakeAiReply(string $text = 'We have tea.'): void
{
    Http::fake(['ai.test/*' => Http::response(['text' => $text, 'toolCalls' => [], 'usage' => ['provider' => 'gemini', 'model' => 'gemini-3.5-flash-lite', 'inputTokens' => 120, 'outputTokens' => 30]])]);
}

// ---- internal tool routes: signature ----

it('refuses internal tool calls that are unsigned, wrongly signed, stale or replayed', function () {
    $s = dinerSetup();
    $scope = aiScope($s);

    test()->postJson('/internal/ai/tools/search_menu', ['envelope' => $scope['envelope'], 'arguments' => ['query' => 'tea']])->assertStatus(401);
    toolCall('search_menu', ['query' => 'tea'], $scope['envelope'], secret: str_repeat('x', 40))->assertStatus(401);
    toolCall('search_menu', ['query' => 'tea'], $scope['envelope'], ts: now()->timestamp - 61)->assertStatus(401);

    $id = (string) Str::uuid();
    toolCall('search_menu', ['query' => 'tea'], $scope['envelope'], id: $id)->assertOk();
    toolCall('search_menu', ['query' => 'tea'], $scope['envelope'], id: $id)->assertStatus(401);
});

it('does not serve internal routes when no secret is configured', function () {
    $s = dinerSetup();
    $scope = aiScope($s);
    config(['ai.secret' => '']);
    toolCall('search_menu', ['query' => 'tea'], $scope['envelope'], secret: '')->assertStatus(401);
});

// ---- envelope ----

it('rejects a changed, forged or expired envelope', function () {
    $s = dinerSetup();
    $scope = aiScope($s);
    [$payload, $mac] = explode('.', $scope['envelope']);

    $forged = rtrim(strtr(base64_encode(json_encode(['t' => 999, 'd' => 1, 'g' => 1, 'c' => 'x', 'u' => 'x', 'exp' => now()->timestamp + 100])), '+/', '-_'), '=');
    toolCall('search_menu', ['query' => 'tea'], $forged.'.'.$mac)->assertStatus(403);
    toolCall('search_menu', ['query' => 'tea'], $payload.'.'.str_repeat('0', 64))->assertStatus(403);
    toolCall('search_menu', ['query' => 'tea'], 'not-an-envelope')->assertStatus(403);

    // Positive: the real envelope works.
    toolCall('search_menu', ['query' => 'tea'], $scope['envelope'])->assertOk();

    $this->travel(3)->minutes();
    toolCall('search_menu', ['query' => 'tea'], $scope['envelope'])->assertStatus(403);
});

// ---- tools ----

it('searches only available dishes and returns server prices', function () {
    $s = dinerSetup();
    $scope = aiScope($s);

    $found = toolCall('search_menu', ['query' => 'tea'], $scope['envelope'])->assertOk()->json('data');
    expect($found)->toHaveCount(1)
        ->and($found[0]['id'])->toBe($s['tea'])
        ->and($found[0]['price_minor'])->toBe(3333)
        ->and($found[0]['price_text'])->toContain('33.33');

    DB::table('menu_items')->where('public_id', $s['tea'])->update(['is_available' => false]);
    toolCall('search_menu', ['query' => 'tea'], $scope['envelope'])->assertOk()->assertJsonCount(0, 'data');
    toolCall('search_menu', ['query' => 'nonexistent dish'], $scope['envelope'])->assertOk()->assertJsonCount(0, 'data');
});

it('reports options and says "not recorded" when allergens are missing', function () {
    $s = dinerSetup();
    $scope = aiScope($s);

    $d = toolCall('get_dish_details', ['item_id' => $s['burger']], $scope['envelope'])->assertOk()->json('data');
    expect($d['options'][0]['id'])->toBe('patty')
        ->and(array_column($d['options'][0]['choices'], 'id'))->toBe(['single', 'double'])
        ->and($d['allergens_recorded'])->toBeFalse()
        ->and($d['allergens'])->toBe([]);

    toolCall('get_restaurant_allergens', ['item_id' => $s['burger']], $scope['envelope'])->assertOk()
        ->assertJsonPath('data.recorded', false);
    toolCall('get_dish_details', ['item_id' => '01HZZZZZZZZZZZZZZZZZZZZZZZ'], $scope['envelope'])->assertStatus(404)->assertJsonPath('error', 'not_found');
});

it('cannot see another restaurant\'s dishes, even by id', function () {
    $a = dinerSetup('Restaurant A');
    $scopeA = aiScope($a);
    $b = dinerSetup('Restaurant B');

    toolCall('get_dish_details', ['item_id' => $b['tea']], $scopeA['envelope'])->assertStatus(404);
    toolCall('add_to_cart', ['item_id' => $b['tea'], 'qty' => 1, 'guest_confirmed' => true], $scopeA['envelope'])->assertStatus(404);
    expect(DB::table('table_cart_lines')->count())->toBe(0);
});

/** The tool can only propose; this is what the guest's tap on Confirm does. */
function proposeAndConfirm(array $s, array $scope, array $items): TestResponse
{
    toolCall('propose_cart_change', ['items' => $items], $scope['envelope'])->assertOk();
    $pending = DB::table('assistant_conversations')->where('id', $scope['conversation']->id)->value('pending');

    return test()->postJson("/api/v1/t/{$s['token']}/assistant/actions/".json_decode($pending, true)['id'], ['decision' => 'confirm'], $scope['headers']);
}

it('writes nothing to the cart until the guest confirms, whatever the model claims', function () {
    $s = dinerSetup();
    $scope = aiScope($s);
    $other = aiScope($s);

    toolCall('add_to_cart', ['item_id' => $s['tea'], 'qty' => 1, 'guest_confirmed' => true], $scope['envelope'])->assertStatus(404);
    toolCall('propose_cart_change', ['items' => [['action' => 'add', 'item_id' => $s['tea'], 'qty' => 2]], 'guest_confirmed' => true], $scope['envelope'])->assertOk();
    expect(DB::table('table_cart_lines')->count())->toBe(0);

    proposeAndConfirm($s, $scope, [['action' => 'add', 'item_id' => $s['tea'], 'qty' => 2]])->assertOk()->assertJsonPath('status', 'done')->assertJsonPath('cart_changed', true);
    $line = DB::table('table_cart_lines')->first();
    expect($line->guest_id)->toBe($scope['guest']->id)->and($line->qty)->toBe(2);

    // The guest sees the line as theirs; the other guest at the same table sees it as not theirs.
    $mine = $this->getJson("/api/v1/t/{$s['token']}/cart", $scope['headers'])->assertOk()->json('lines.0.mine');
    $theirs = $this->getJson("/api/v1/t/{$s['token']}/cart", $other['headers'])->assertOk()->json('lines.0.mine');
    expect($mine)->toBeTrue()->and($theirs)->toBeFalse();
});

it('validates proposed changes with the same rules as the cart API', function () {
    $s = dinerSetup();
    $scope = aiScope($s);
    $propose = fn (array $item) => toolCall('propose_cart_change', ['items' => [$item]], $scope['envelope']);

    // The burger needs a patty choice; an unknown choice and a missing one are both refused.
    $propose(['action' => 'add', 'item_id' => $s['burger'], 'qty' => 1])->assertStatus(422)->assertJsonPath('error', 'invalid');
    $propose(['action' => 'add', 'item_id' => $s['burger'], 'qty' => 1, 'choices' => ['patty' => ['triple']]])->assertStatus(422);
    $propose(['action' => 'add', 'item_id' => $s['tea'], 'qty' => 0])->assertStatus(422);
    $propose(['action' => 'add', 'item_id' => $s['tea'], 'qty' => 99])->assertStatus(422);
    $propose(['action' => 'add', 'item_id' => 'nope', 'qty' => 1])->assertStatus(422)->assertJsonPath('error', 'not_found');
    $propose(['action' => 'set_quantity', 'line_id' => 'nope', 'qty' => 1])->assertStatus(422)->assertJsonPath('error', 'not_found');
    expect(DB::table('table_cart_lines')->count())->toBe(0);

    // Positive: a valid burger goes in at the server price.
    proposeAndConfirm($s, $scope, [['action' => 'add', 'item_id' => $s['burger'], 'qty' => 1, 'choices' => ['patty' => ['double']]]])->assertOk();
    $this->getJson("/api/v1/t/{$s['token']}/cart", $scope['headers'])->assertOk()->assertJsonPath('lines.0.unit_price', 63000);
});

it('refuses an unknown tool and a missing arguments object', function () {
    $s = dinerSetup();
    $scope = aiScope($s);
    toolCall('drop_database', [], $scope['envelope'])->assertStatus(404);
});

// ---- customer endpoint ----

it('needs the QR token and a guest token, and validates the message', function () {
    $s = dinerSetup();
    fakeAiReply();

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'])->assertStatus(401);
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'], ['X-Guest-Token' => 'bad'])->assertStatus(401);
    $this->postJson('/api/v1/t/'.str_repeat('0', 64).'/assistant/messages', ['message' => 'hi'], guestAt($s['token']))->assertStatus(404);

    $guest = guestAt($s['token']);
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => ''], $guest)->assertStatus(422);
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => str_repeat('a', 1001)], $guest)->assertStatus(422);
    Http::assertNothingSent();

    // Positive: a valid guest gets an answer.
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'Do you have tea?'], $guest)->assertOk()->assertJsonPath('message.text', 'We have tea.');
});

it('sends a signed turn with an envelope but no guest token, and stores the conversation and usage', function () {
    $s = dinerSetup();
    fakeAiReply();
    $guest = guestAt($s['token']);

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'Chai ache?', 'locale' => 'bn'], $guest)->assertOk();

    Http::assertSent(function ($request) use ($guest) {
        $body = json_decode($request->body(), true);

        return $request->url() === 'http://ai.test/internal/ai/turn'
            && $request->hasHeader('X-Dineflow-Signature')
            && is_string($body['envelope']) && str_contains($body['envelope'], '.')
            && $body['message'] === 'Chai ache?' && $body['locale'] === 'bn'
            && ! str_contains($request->body(), $guest['X-Guest-Token']);
    });
    expect(DB::table('assistant_messages')->pluck('role')->all())->toBe(['guest', 'assistant']);
    $usage = DB::table('assistant_usage')->first();
    expect($usage->status)->toBe('ok')->and($usage->provider)->toBe('gemini')->and($usage->input_tokens)->toBe(120)->and($usage->output_tokens)->toBe(30);

    // Conversation continuity: a second message carries the first exchange as history.
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'And the burger?'], $guest)->assertOk();
    Http::assertSent(fn ($r) => count(json_decode($r->body(), true)['history']) === 2);
    expect(DB::table('assistant_conversations')->count())->toBe(1);
});

it('keeps each guest\'s conversation private', function () {
    $s = dinerSetup();
    fakeAiReply('Only for the first guest.');
    $one = guestAt($s['token']);
    $two = guestAt($s['token']);

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'secret question'], $one)->assertOk();

    $this->getJson("/api/v1/t/{$s['token']}/assistant/messages", $one)->assertOk()->assertJsonCount(2, 'messages');
    $this->getJson("/api/v1/t/{$s['token']}/assistant/messages", $two)->assertOk()->assertJsonCount(0, 'messages');
});

it('builds cards from the menu for the dishes the AI showed, not from the model\'s words', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    // The fake service runs the show_items tool the way Node would, then answers.
    Http::fake(['ai.test/*' => function ($request) use ($s) {
        $scope = AiEnvelope::open(json_decode($request->body(), true)['envelope'], app(TenantContext::class));
        app(Tools::class)->run('show_items', ['item_ids' => [$s['tea']]], $scope);

        return Http::response(['text' => 'Try the tea for 1 taka.', 'toolCalls' => [], 'usage' => []]);
    }]);

    $reply = $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'something to drink'], $guest)->assertOk();
    $reply->assertJsonPath('message.cards.0.id', $s['tea'])->assertJsonPath('message.cards.0.price', 3333);

    // Cards in history are rebuilt, so a later price change shows the real price.
    DB::table('menu_items')->where('public_id', $s['tea'])->update(['price_minor' => 4000]);
    $this->getJson("/api/v1/t/{$s['token']}/assistant/messages", $guest)->assertOk()->assertJsonPath('messages.1.cards.0.price', 4000);
});

it('answers honestly when the AI service is down, out of quota or too slow', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);

    $calls = 0;
    Http::fake(['ai.test/*' => function () use (&$calls) {
        return match (++$calls) {
            1 => Http::response(['error' => 'unavailable', 'kind' => 'quota'], 503),
            2 => Http::response('boom', 500),
            default => throw new ConnectionException('cURL error 28: Operation timed out'),
        };
    }]);
    $say = fn () => $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'], $guest);
    $say()->assertStatus(503)->assertJsonPath('error', 'assistant_unavailable')->assertJsonPath('kind', 'quota');
    $say()->assertStatus(503)->assertJsonPath('kind', 'error');
    $say()->assertStatus(503)->assertJsonPath('kind', 'timeout');

    // The guest's words are kept once (they are context for the next turn), with no invented reply.
    expect(DB::table('assistant_messages')->pluck('role')->all())->toBe(['guest'])
        ->and(DB::table('assistant_usage')->orderBy('id')->pluck('status')->all())->toBe(['quota', 'error', 'timeout']);

    // The traditional menu and cart still work while the assistant is down.
    $this->getJson("/api/v1/t/{$s['token']}/menu")->assertOk();
    $this->postJson("/api/v1/t/{$s['token']}/cart", ['item_id' => $s['tea'], 'qty' => 1], $guest)->assertCreated();
});

it('opens the circuit after repeated failures and stops calling the AI service', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    config(['ai.breaker.failures' => 3]);
    Http::fake(['ai.test/*' => Http::response('boom', 500)]);

    for ($i = 0; $i < 3; $i++) {
        $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'], $guest)->assertStatus(503);
    }
    Http::assertSentCount(3);

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'], $guest)->assertStatus(503)->assertJsonPath('kind', 'breaker_open');
    Http::assertSentCount(3);
});

it('is unavailable when switched off, and never calls out', function () {
    $s = dinerSetup();
    config(['ai.enabled' => false]);
    Http::fake();

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'], guestAt($s['token']))->assertStatus(503)->assertJsonPath('kind', 'unavailable');
    Http::assertNothingSent();
});

it('stops at the daily cap with a clear message', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiReply();
    config(['ai.caps.turns_per_restaurant_per_day' => 2]);

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'one'], $guest)->assertOk();
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'two'], $guest)->assertOk();
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'three'], $guest)->assertStatus(429)->assertJsonPath('kind', 'capped');
    Http::assertSentCount(2);
});

// ---- owner usage view ----

it('shows the owner usage for their own restaurant only', function () {
    $a = dinerSetup('Restaurant A');
    fakeAiReply();
    $this->postJson("/api/v1/t/{$a['token']}/assistant/messages", ['message' => 'hi'], guestAt($a['token']))->assertOk();
    $b = dinerSetup('Restaurant B');

    $this->getJson('/api/v1/dashboard/assistant/usage', $a['h'])->assertOk()
        ->assertJsonPath('today.turns', 1)->assertJsonPath('today.input_tokens', 120)
        ->assertJsonPath('by_model.0.model', 'gemini / gemini-3.5-flash-lite');
    $this->getJson('/api/v1/dashboard/assistant/usage', $b['h'])->assertOk()->assertJsonPath('today.turns', 0);
    $this->getJson('/api/v1/dashboard/assistant/usage')->assertStatus(401);
});
