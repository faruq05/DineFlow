<?php

use App\Modules\Assistant\AiEnvelope;
use App\Modules\Assistant\DishMentions;
use App\Modules\Assistant\OrderIntent;
use App\Modules\Assistant\ReplyGuard;
use App\Modules\Assistant\SpiceQuestion;
use App\Modules\Assistant\Tools;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

// Direct add-to-cart, dish cards, claim checks and streaming. Reuses dinerSetup, guestAt and
// fakeAiReply. The Node service is replaced by Http::fake: nothing here calls a real model.

beforeEach(function () {
    config(['ai.enabled' => true, 'ai.secret' => str_repeat('s', 40), 'ai.url' => 'http://ai.test']);
    Cache::flush();
});

/** The fake model calls the cart tool the way Node would, then answers. */
function fakeAiAdds(array $items, string $text = 'Enjoy!', int $calls = 1, int $status = 200): void
{
    Http::fake(['ai.test/*' => function ($request) use ($items, $text, $calls, $status) {
        $scope = AiEnvelope::open(json_decode($request->body(), true)['envelope'], app(TenantContext::class));
        for ($i = 0; $i < $calls; $i++) {
            app(Tools::class)->run('change_cart', ['items' => $items], $scope);
        }

        return $status === 200 ? Http::response(['text' => $text, 'toolCalls' => [], 'usage' => []]) : Http::response(['kind' => 'upstream'], $status);
    }]);
}

it('tells an order apart from a question', function (string $message, bool $order) {
    expect(OrderIntent::isOrder($message))->toBe($order);
})->with([
    ['Add one chicken burger', true], ['I\'ll take that', true], ['can I get two teas please', true], ['yes', true],
    ['ekta burger dao', true], ['একটা বার্গার দিন', true], ['make the butter chicken two', true],
    ['what comes with the burger?', false], ['should I add a drink', false], ['don\'t add it', false],
    ['recommend something', false], ['do you have tea', false], ['two teas', false], ['দাম কত', false],
]);

it('adds an ordered dish at once, with the server\'s own words and price', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiAdds([['action' => 'add', 'item_id' => $s['tea'], 'qty' => 2]], 'Would you like me to add the Tea to your cart? Enjoy!', calls: 2);

    $reply = $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'Add two teas'], $guest)->assertOk();

    $reply->assertJsonPath('cart_changed', true)->assertJsonPath('message.action', null);
    expect($reply->json('message.text'))->toStartWith('Your cart is updated: added 2 × Tea, BDT 66.66.')->not->toContain('Would you like')
        ->and($reply->json('message.cards') ?? [])->toBe([])
        ->and((int) DB::table('table_cart_lines')->sum('qty'))->toBe(2); // the repeated tool call added nothing
});

it('adds nothing for a question, and removes at once when asked, never with a Confirm button', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    $say = fn (string $m) => $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => $m], $guest)->assertOk();

    fakeAiAdds([['action' => 'add', 'item_id' => $s['tea'], 'qty' => 1]]);
    $say('what about a tea?')->assertJsonPath('cart_changed', false)->assertJsonPath('message.action', null);
    expect(DB::table('table_cart_lines')->count())->toBe(0);

    $say('add a tea')->assertJsonPath('cart_changed', true);
    $line = DB::table('table_cart_lines')->value('public_id');
    Http::swap(new Factory);
    fakeAiAdds([['action' => 'set_quantity', 'line_id' => $line, 'qty' => 0]]);
    $remove = $say('please remove the tea');
    $remove->assertJsonPath('cart_changed', true)->assertJsonPath('message.action', null);
    expect($remove->json('message.text'))->not->toContain('Please confirm')
        ->and(DB::table('table_cart_lines')->count())->toBe(0);
});

it('still tells the guest about an added dish when the model then fails', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiAdds([['action' => 'add', 'item_id' => $s['tea'], 'qty' => 1]], status: 503);

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'add a tea'], $guest)->assertOk()
        ->assertJsonPath('cart_changed', true)->assertJsonPath('message.text', 'Your cart is updated: added 1 × Tea, BDT 33.33.');
});

it('sends the matching dishes with the message, not the whole menu', function () {
    $s = dinerSetup();
    $category = DB::table('menu_categories')->value('id');
    foreach (range(1, 12) as $n) {
        $this->postJson('/api/v1/dashboard/menu/items', ['menu_category_id' => $category, 'name_en' => "Curry $n", 'price_minor' => 1000], $s['h'])->assertCreated();
    }
    fakeAiReply('Yes.');

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'do you have tea'], guestAt($s['token']))->assertOk();

    Http::assertSent(function ($request) use ($s) {
        $dishes = $request['context']['menu']['dishes'];

        return $dishes[0]['id'] === $s['tea'] && count($dishes) <= 8;
    });
});

it('shows one card per named dish and does not repeat the previous reply\'s cards', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiReply('The Tea and the Burger go well together. Tea is hot.');
    $say = fn (string $m) => $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => $m], $guest)->assertOk();

    expect(array_column($say('something nice')->json('message.cards'), 'id'))->toBe([$s['tea'], $s['burger']])
        ->and($say('and?')->json('message.cards') ?? [])->toBe([])
        ->and(array_column($say('show me the burger again')->json('message.cards'), 'id'))->toBe([$s['burger']]);
});

it('does not read a dish inside a longer name twice', function () {
    $dishes = [['id' => 'a', 'name' => 'Biryani'], ['id' => 'b', 'name' => 'Chicken Biryani']];

    expect(array_column(DishMentions::in('Our Chicken Biryani is here.', $dishes), 'id'))->toBe(['b']);
});

it('keeps only claims the restaurant\'s data supports', function (string $sentence, ?string $fault) {
    $dishes = [
        ['id' => 'f', 'name' => 'Fish Curry', 'name_bn' => null, 'description' => 'A light fish curry', 'tags' => ['halal'], 'options' => [], 'allergens' => ['Fish'], 'prep_minutes' => 10, 'calories' => 320, 'available' => true],
        ['id' => 'm', 'name' => 'Mutton Roast', 'name_bn' => null, 'description' => 'Slow cooked', 'tags' => [], 'options' => [], 'allergens' => [], 'prep_minutes' => 45, 'calories' => null, 'available' => true],
    ];

    expect(ReplyGuard::fault($sentence, [32000], $dishes))->toBe($fault);
})->with([
    ['The Fish Curry is light and quick, 10 minutes.', null],
    ['The Fish Curry has 320 calories and is halal.', null],
    ['The Fish Curry contains fish.', null],
    ['We do not have popularity data.', null],
    ['Would the Mutton Roast be too spicy for you?', null],
    ['The Mutton Roast is quick.', 'prep_time'],
    ['The Fish Curry takes 5 minutes.', 'prep_time'],
    ['The Mutton Roast is light.', 'quality'],
    ['The Fish Curry is healthy.', 'quality'],
    ['The Mutton Roast is halal.', 'dietary'],
    ['The Fish Curry is vegetarian.', 'dietary'],
    ['The Fish Curry has 100 calories.', 'nutrition'],
    ['The Mutton Roast contains nuts.', 'allergen'],
    ['The Mutton Roast is nut-free.', 'allergen'],
    ['The Fish Curry does not contain dairy.', 'allergen'],
    ['The Fish Curry is made with chicken.', 'ingredient'],
    ['The Fish Curry is today\'s special.', 'promotion'],
    ['We have 20% off on Mutton Roast.', 'promotion'],
    ['It is our best dish.', 'superlative'],
    ['Fish Curry is our best-seller.', 'popularity'],
    ['The Fish Curry is BDT 99.', 'price'],
    ['I have added the Fish Curry to your cart.', 'cart_claim'],
    ['Fish Curry added.', 'cart_claim'],
    ['Fish Curry is currently unavailable.', 'availability'],
    ['Shall I add the Fish Curry?', 'cart_offer'],
]);

it('streams checked sentences and saves the same text', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    $lines = array_map(fn ($l) => json_encode($l), [
        ['t' => 'delta', 'text' => 'Try the Tea. It is our best-'],
        ['t' => 'delta', 'text' => 'seller. It is BDT 33.'],
        ['t' => 'delta', 'text' => '33 a cup.'],
        ['t' => 'done', 'text' => 'Try the Tea. It is our best-seller. It is BDT 33.33 a cup.', 'toolCalls' => [], 'usage' => ['provider' => 'gemini', 'model' => 'm'], 'timing' => ['providerMs' => 40, 'modelCalls' => 1, 'timeouts' => 1, 'fallback' => true]],
    ]);
    Http::fake(['ai.test/*' => Http::response(implode("\n", $lines)."\n")]);

    $res = $this->post("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'a drink?'], $guest + ['Accept' => 'text/event-stream']);
    $res->assertOk();
    expect($res->headers->get('content-type'))->toContain('text/event-stream');
    $body = $res->streamedContent();
    preg_match_all('/^event: (\w+)\ndata: (.*)$/m', $body, $m, PREG_SET_ORDER);
    $events = array_map(fn ($e) => [$e[1], json_decode($e[2], true)], $m);

    $shown = implode('', array_map(fn ($e) => $e[0] === 'delta' ? $e[1]['text'] : '', $events));
    expect($shown)->toBe('Try the Tea. It is BDT 33.33 a cup.')
        ->and($body)->not->toContain('best-')
        ->and(end($events)[0])->toBe('done')
        ->and(end($events)[1]['message']['text'])->toBe($shown)
        ->and(end($events)[1]['message']['cards'][0]['id'])->toBe($s['tea']);
    Http::assertSent(fn ($request) => $request['stream'] === true);
    $usage = DB::table('assistant_usage')->first();
    expect((bool) $usage->fallback)->toBeTrue()->and($usage->timeouts)->toBe(1)->and($usage->model_calls)->toBe(1)->and($usage->ttft_ms)->not->toBeNull();
});

it('does not save a reply that stopped half way', function () {
    $s = dinerSetup();
    Http::fake(['ai.test/*' => Http::response(json_encode(['t' => 'delta', 'text' => 'Try the Tea. And then'])."\n")]);

    $body = $this->post("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'], guestAt($s['token']) + ['Accept' => 'text/event-stream'])->streamedContent();

    expect($body)->toContain('event: error')->not->toContain('event: done')
        ->and(DB::table('assistant_messages')->where('role', 'assistant')->count())->toBe(0);
});

it('asks which dish when "that" could mean several', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    $say = fn (string $m) => $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => $m], $guest)->assertOk();
    fakeAiReply('Try the Tea or the Burger.');
    $say('something nice');

    Http::swap(new Factory);
    fakeAiAdds([['action' => 'add', 'item_id' => $s['tea'], 'qty' => 1]], 'Which one, the Tea or the Burger?');
    $asked = $say('I will take that')->assertJsonPath('cart_changed', false)->assertJsonPath('message.action', null);
    expect($asked->json('message.text'))->toBe('Which one would you like: Burger, Tea?')
        ->and(DB::table('table_cart_lines')->count())->toBe(0);
    // Naming one in answer is the order.
    $say('the Tea then')->assertJsonPath('cart_changed', true);
});

it('announces an added dish as soon as the tool has run', function () {
    $s = dinerSetup();
    Http::fake(['ai.test/*' => function ($request) use ($s) {
        $scope = AiEnvelope::open(json_decode($request->body(), true)['envelope'], app(TenantContext::class));
        app(Tools::class)->run('change_cart', ['items' => [['action' => 'add', 'item_id' => $s['tea'], 'qty' => 1]]], $scope);

        return Http::response(json_encode(['t' => 'tool', 'name' => 'change_cart'])."\n".json_encode(['t' => 'error', 'kind' => 'upstream'])."\n");
    }]);

    $body = $this->post("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'add a tea'], guestAt($s['token']) + ['Accept' => 'text/event-stream'])->streamedContent();

    expect(substr_count($body, 'added 1 × Tea'))->toBeGreaterThanOrEqual(2) // the delta and the saved message
        ->and($body)->toContain('event: done')->not->toContain('event: error')
        ->and((int) DB::table('table_cart_lines')->sum('qty'))->toBe(1);
});

it('keeps one chat per browser tab and ends it when the bill is paid', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiReply('Hello.');
    $url = "/api/v1/t/{$s['token']}/assistant/messages";
    $tab = fn (string $id) => $guest + ['X-Chat-Session' => $id];
    $count = fn (string $id) => count($this->getJson($url, $tab($id))->assertOk()->json('messages'));

    $this->postJson($url, ['message' => 'hi'], $tab('tab-one-1234'))->assertOk();
    // Reloading the tab keeps the chat; a new tab starts clean, without the first one's history.
    expect($count('tab-one-1234'))->toBe(2)->and($count('tab-two-1234'))->toBe(0);
    $this->postJson($url, ['message' => 'hello again'], $tab('tab-two-1234'))->assertOk();
    expect($count('tab-two-1234'))->toBe(2);

    $c = DB::table('assistant_conversations')->first();
    $session = DB::table('table_sessions')->insertGetId([
        'tenant_id' => $c->tenant_id, 'dining_table_id' => $c->dining_table_id, 'public_id' => (string) Str::ulid(),
        'status' => 'closed', 'closed_at' => now()->addSecond(), 'created_at' => now(), 'updated_at' => now(),
    ]);

    expect($session)->toBeGreaterThan(0)->and($count('tab-one-1234'))->toBe(0)->and($count('tab-two-1234'))->toBe(0);
});

it('adds any order the guest words their own way, never asking to confirm', function (string $message) {
    $s = dinerSetup();
    fakeAiAdds([['action' => 'add', 'item_id' => $s['tea'], 'qty' => 1]]);

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => $message], guestAt($s['token']))->assertOk()
        ->assertJsonPath('cart_changed', true)->assertJsonPath('message.action', null);
})->with(['ok then a tea', 'a tea', 'yeahhhhh', 'tea for me', 'ekta cha', 'can i get a tea?']);

it('asks which dish when "ok then" follows several', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiReply('We have Burger and Tea.');
    $say = fn (string $m) => $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => $m], $guest)->assertOk();

    $say('what do you have?');
    $reply = $say('ok then')->assertJsonPath('cart_changed', false)->assertJsonPath('message.action', null);
    expect($reply->json('message.text'))->toStartWith('Which one would you like:')->toContain('Burger')->toContain('Tea');
    Http::assertSentCount(1);

    Http::swap(new Factory);
    fakeAiAdds([['action' => 'add', 'item_id' => $s['tea'], 'qty' => 1]]);
    $say('tea')->assertJsonPath('cart_changed', true);
});

it('tells a removal apart from a question about one', function (string $message, bool $removal) {
    expect(OrderIntent::isRemoval($message))->toBe($removal);
})->with([
    ['remove the tea', true], ['can you take the burger off?', true], ['I don\'t want the tea', true], ['make it one', true],
    ['cha bad dao', true], ['চা বাদ দিন', true], ['replace the tea with a coke', true], ['yes', true],
    ['don\'t remove it', false], ['should I remove the tea?', false], ['what is in the tea?', false], ['add a tea', false],
]);

it('shows dish names as plain text, without links or codes', function () {
    $s = dinerSetup();
    fakeAiReply('Try the [Burger](dish:01M9Q6M7B30PH6TTN2WTW429PG) or the **Tea** (dish:01M9Q6M7SA8TQN6KFQY8EA0KMF).');

    $reply = $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'lunch ideas?'], guestAt($s['token']))->assertOk();

    expect($reply->json('message.text'))->toBe('Try the Burger or the Tea.');
});

it('asks how hot the guest likes it, with no dish named, when no spice level is recorded', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    Http::fake(['ai.test/*' => Http::response(['text' => 'Try the Burger.', 'toolCalls' => []])]);

    $reply = $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'I want something spicy for lunch'], $guest)->assertOk()
        ->assertJsonPath('cart_changed', false)->assertJsonPath('message.action', null);

    expect($reply->json('message.text'))->toContain('How hot do you like it')->not->toContain('Burger')->not->toContain('Tea');
    Http::assertNothingSent(); // the model is not asked: the server knows the menu has no heat levels
    expect(DB::table('assistant_conversations')->value('memory'))->toContain('"open_question":"spice"');
});

it('picks by the recorded spice level instead of asking', function () {
    $s = dinerSetup();
    DB::table('menu_items')->where('public_id', $s['burger'])->update(['spice_level' => 'hot']);
    fakeAiReply('The Burger is hot.');

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'something spicy please'], guestAt($s['token']))->assertOk()
        ->assertJsonPath('message.text', 'The Burger is hot.');
    Http::assertSentCount(1);
});

it('does not ask again once the guest has said how hot they like it', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiReply('We have Burger and Tea.');
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'hi'], $guest)->assertOk();
    DB::table('assistant_conversations')->update(['memory->spice' => 'medium']);
    Http::swap(new Factory);
    fakeAiReply('Something medium, then.');

    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'something spicy please'], $guest)->assertOk()
        ->assertJsonPath('message.text', 'Something medium, then.');
});

it('does not treat "hot chocolate" as a request for heat', function () {
    expect(SpiceQuestion::needed('a hot chocolate', [['spice_level' => null]], ['spice' => null]))->toBeFalse()
        ->and(SpiceQuestion::needed('something hot to eat', [['spice_level' => null]], ['spice' => null]))->toBeTrue();
});

it('records Groq token counts as an estimate, and only when the service says so', function () {
    $s = dinerSetup();
    Http::fake(['ai.test/*' => Http::response(['text' => 'Try the Tea.', 'toolCalls' => [], 'usage' => ['provider' => 'groq', 'model' => 'llama', 'inputTokens' => 300, 'outputTokens' => 12, 'estimated' => true]])]);
    $this->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'what is good?'], guestAt($s['token']))->assertOk();

    $row = DB::table('assistant_usage')->where('provider', 'groq')->where('purpose', 'turn')->first();
    expect($row)->not->toBeNull()->and($row->input_tokens)->toBe(300)->and($row->output_tokens)->toBe(12)->and((bool) $row->tokens_estimated)->toBeTrue();
});

it('does not add a dish the guest only names after being asked how hot', function () {
    $s = dinerSetup();
    $guest = guestAt($s['token']);
    fakeAiAdds([['action' => 'add', 'item_id' => $s['tea'], 'qty' => 1]]);
    test()->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'I want something spicy'], $guest)->assertOk();
    test()->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'tea'], $guest)->assertOk();

    expect(DB::table('table_cart_lines')->count())->toBe(0);

    test()->postJson("/api/v1/t/{$s['token']}/assistant/messages", ['message' => 'add a tea'], $guest)->assertOk()->assertJsonPath('cart_changed', true);
});
