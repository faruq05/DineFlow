<?php

namespace App\Modules\Assistant\Http;

use App\Http\Controllers\Controller;
use App\Modules\Assistant\CartActions;
use App\Modules\Assistant\MessagePayload;
use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use App\Modules\Assistant\Models\AssistantUsage;
use App\Modules\Assistant\Settings;
use App\Modules\Assistant\Tools;
use App\Modules\Assistant\TurnRunner;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The owner's test chat: the real model and the real menu, but a test cart kept on the conversation.
 * Nothing here can reach a table, a guest, a cart or an order.
 */
class PlaygroundController extends Controller
{
    public function __construct(private TurnRunner $turns, private CartActions $cart, private MessagePayload $payload, private Tools $tools) {}

    public function store(Request $request): JsonResponse
    {
        $conversation = AssistantConversation::create(['kind' => 'playground', 'user_id' => $request->user()->id, 'locale' => 'en', 'test_cart' => [], 'last_active_at' => now()]);

        return $this->state($conversation, 201);
    }

    public function show(Request $request, string $conversation): JsonResponse
    {
        return $this->state($this->find($request, $conversation));
    }

    public function message(Request $request, string $conversation): JsonResponse
    {
        $data = $request->validate(['message' => ['required', 'string', 'min:1', 'max:1000'], 'config' => ['sometimes', 'in:draft,published']]);
        $c = $this->find($request, $conversation);
        $used = AssistantUsage::query()->where('is_test', true)->where('purpose', 'turn')->where('created_at', '>=', now()->startOfDay())->count();
        if ($used >= (int) config('ai.caps.playground_turns_per_day')) {
            return response()->json(['error' => 'assistant_capped', 'message' => 'The playground has reached its limit for today.'], 429);
        }
        $draft = ($data['config'] ?? 'draft') === 'draft';
        ['config' => $published, 'version' => $version] = Settings::published();

        $result = $this->turns->run($c, $data['message'], 'en', $draft ? Settings::draft() : $published, $draft ? null : $version, null);
        if (! $result['ok']) {
            return response()->json(['error' => 'assistant_unavailable', 'kind' => $result['kind'], 'detail' => $result['detail'] ?? null, 'message' => 'The model call failed: '.$result['kind'].'.'], 503);
        }

        return $this->state($c->refresh());
    }

    public function act(Request $request, string $conversation, string $action): JsonResponse
    {
        $data = $request->validate(['decision' => ['required', 'in:confirm,cancel']]);
        $c = $this->find($request, $conversation);
        $result = $this->cart->resolve($c, $action, $data['decision'] === 'confirm', null, $c->memory['language'] ?? 'en');
        AssistantMessage::create(['conversation_id' => $c->id, 'role' => 'assistant', 'text' => $result['text'], 'events' => ['action' => $result['status'], 'changes' => $result['changes']]]);

        return $this->state($c->refresh());
    }

    private function find(Request $request, string $publicId): AssistantConversation
    {
        return AssistantConversation::query()->where('kind', 'playground')->where('user_id', $request->user()->id)->where('public_id', $publicId)->firstOrFail();
    }

    private function state(AssistantConversation $c, int $status = 200): JsonResponse
    {
        $messages = AssistantMessage::query()->where('conversation_id', $c->id)->orderBy('id')->get();
        $list = $this->payload->list($c, $messages);
        foreach ($messages->values() as $i => $m) {
            $list[$i]['events'] = $m->events;
        }
        $names = array_column($this->tools->dishes(), 'name', 'id');
        $memory = $c->memory;
        foreach (['rejected', 'suggested'] as $key) {
            if (isset($memory[$key])) {
                $memory[$key] = array_map(fn ($x) => $names[is_array($x) ? $x['id'] : $x] ?? 'Removed dish', $memory[$key]);
            }
        }

        return response()->json([
            'id' => $c->public_id, 'messages' => $list, 'memory' => $memory, 'summary' => $c->summary,
            'test_cart' => array_map(fn ($l) => ['name' => $l['name'], 'qty' => $l['qty']], $this->cart->lines($c, $this->tools->dishes())),
        ], $status);
    }
}
