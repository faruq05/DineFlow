<?php

namespace App\Modules\Assistant\Http;

use App\Http\Controllers\Controller;
use App\Modules\Assistant\AiEnvelope;
use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use App\Modules\Assistant\Models\AssistantUsage;
use App\Modules\Assistant\Tools;
use App\Modules\Menu\PublicMenu;
use App\Support\Ai\AiClient;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * The guest's chat with the AI waiter. The guest and table come from the QR token and guest token,
 * as for the cart. The AI service never sees a token: it gets a signed envelope for this turn only.
 */
class AssistantController extends Controller
{
    private const UNAVAILABLE = 'The assistant is not available right now. You can still use the menu.';

    public function __construct(private TenantContext $context, private AiClient $ai, private PublicMenu $menu) {}

    public function index(Request $request): JsonResponse
    {
        $conversation = $this->current($request);
        $messages = $conversation
            ? AssistantMessage::query()->where('conversation_id', $conversation->id)->orderByDesc('id')->limit(30)->get()->reverse()->values()
            : collect();

        return response()->json(['messages' => $messages->map(fn ($m) => $this->payload($m))->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['message' => ['required', 'string', 'min:1', 'max:1000'], 'locale' => ['sometimes', 'in:en,bn']]);
        $tenant = $this->context->get();
        $guest = $request->attributes->get('tableGuest');
        $table = $request->attributes->get('diningTable');

        $today = now()->startOfDay();
        $capped = AssistantUsage::query()->where('created_at', '>=', $today)->where('status', '!=', 'capped')->count() >= (int) config('ai.caps.turns_per_restaurant_per_day')
            || AssistantMessage::query()->where('role', 'guest')->where('created_at', '>=', $today)
                ->whereIn('conversation_id', AssistantConversation::query()->where('guest_id', $guest->id)->select('id'))->count() >= (int) config('ai.caps.turns_per_guest_per_day');
        if ($capped) {
            AssistantUsage::create(['status' => 'capped']);

            return response()->json(['error' => 'assistant_capped', 'kind' => 'capped', 'message' => 'The assistant has reached its limit for today. You can still use the menu.'], 429);
        }

        $conversation = $this->current($request) ?? AssistantConversation::create([
            'dining_table_id' => $table->id, 'guest_id' => $guest->id, 'locale' => $data['locale'] ?? 'en', 'last_active_at' => now(),
        ]);
        $history = AssistantMessage::query()->where('conversation_id', $conversation->id)->orderByDesc('id')->limit(10)->get()->reverse()
            ->map(fn ($m) => ['role' => $m->role, 'text' => Str::limit($m->text, 1500, '')])->values()->all();

        $turn = (string) Str::ulid();
        $started = microtime(true);
        $result = $this->ai->turn([
            'envelope' => AiEnvelope::issue($conversation, $turn),
            'locale' => $data['locale'] ?? $conversation->locale,
            'restaurant_name' => $tenant->name,
            'history' => $history,
            'message' => $data['message'],
        ]);
        $latency = (int) round((microtime(true) - $started) * 1000);
        $events = Tools::turnEvents($turn);

        if (! $result['ok']) {
            AssistantUsage::create(['conversation_id' => $conversation->id, 'latency_ms' => $latency, 'status' => $result['kind']]);
            Log::warning('assistant turn failed', ['tenant' => $tenant->id, 'kind' => $result['kind'], 'latency_ms' => $latency]);

            return response()->json(['error' => 'assistant_unavailable', 'kind' => $result['kind'], 'message' => self::UNAVAILABLE], 503);
        }

        $usage = $result['usage'];
        AssistantUsage::create([
            'conversation_id' => $conversation->id, 'provider' => $usage['provider'] ?? null, 'model' => $usage['model'] ?? null,
            'input_tokens' => (int) ($usage['inputTokens'] ?? 0), 'output_tokens' => (int) ($usage['outputTokens'] ?? 0),
            'latency_ms' => $latency, 'status' => 'ok',
        ]);
        AssistantMessage::create(['conversation_id' => $conversation->id, 'role' => 'guest', 'text' => $data['message']]);
        $reply = AssistantMessage::create([
            'conversation_id' => $conversation->id, 'role' => 'assistant', 'text' => $result['text'],
            'blocks' => $events['shown'] === [] ? null : [['type' => 'cards', 'item_ids' => $events['shown']]],
        ]);
        $conversation->update(['last_active_at' => now()]);

        return response()->json(['message' => $this->payload($reply), 'cart_changed' => $events['cart_changed']]);
    }

    private function current(Request $request): ?AssistantConversation
    {
        return AssistantConversation::query()->where('guest_id', $request->attributes->get('tableGuest')->id)
            ->where('last_active_at', '>=', now()->subHours((int) config('ai.conversation_hours')))->latest('id')->first();
    }

    /** @return array<string, mixed> */
    private function payload(AssistantMessage $m): array
    {
        $ids = collect($m->blocks ?? [])->where('type', 'cards')->pluck('item_ids')->flatten()->all();

        return ['id' => $m->id, 'role' => $m->role, 'text' => $m->text, 'cards' => $ids === [] ? [] : $this->cards($ids), 'created_at' => $m->created_at?->toIso8601String()];
    }

    /**
     * Cards are built from the menu now, so price and availability are never the model's words.
     *
     * @param  list<string>  $ids
     * @return list<array<string, mixed>>
     */
    private function cards(array $ids): array
    {
        $byId = [];
        foreach ($this->menu->categories($this->context->get()) as $category) {
            foreach ($category['items'] as $item) {
                $byId[$item['id']] = $item;
            }
        }

        return array_values(array_filter(array_map(fn ($id) => $byId[$id] ?? null, $ids)));
    }
}
