<?php

namespace App\Modules\Assistant\Http;

use App\Http\Controllers\Controller;
use App\Modules\Assistant\CartActions;
use App\Modules\Assistant\MessagePayload;
use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use App\Modules\Assistant\Models\AssistantUsage;
use App\Modules\Assistant\Settings;
use App\Modules\Assistant\TurnRunner;
use App\Modules\Billing\Models\Payment;
use App\Modules\Ordering\Models\TableSession;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The guest's chat with the AI waiter. The guest and table come from the QR token and guest token,
 * as for the cart. The AI service never sees a token: it gets a signed envelope for this turn only.
 */
class AssistantController extends Controller
{
    private const UNAVAILABLE = 'The assistant is not available right now. You can still use the menu.';

    public function __construct(private TurnRunner $turns, private CartActions $cart, private MessagePayload $payload) {}

    /** What the chat calls itself. No guest token needed. */
    public function show(): JsonResponse
    {
        ['config' => $config] = Settings::published();

        return response()->json(['enabled' => $config['enabled'], 'name' => $config['name'], 'greeting' => $config['greeting']]);
    }

    public function index(Request $request): JsonResponse
    {
        $conversation = $this->current($request);
        $messages = $conversation
            ? AssistantMessage::query()->where('conversation_id', $conversation->id)->orderByDesc('id')->limit(30)->get()->reverse()->values()
            : collect();

        return response()->json(['messages' => $this->payload->list($conversation, $messages)]);
    }

    public function store(Request $request): JsonResponse|StreamedResponse
    {
        $data = $request->validate(['message' => ['required', 'string', 'min:1', 'max:1000'], 'locale' => ['sometimes', 'in:en,bn']]);
        $guest = $request->attributes->get('tableGuest');
        $table = $request->attributes->get('diningTable');
        ['config' => $config, 'version' => $version] = Settings::published();
        if (! $config['enabled']) {
            return $this->unavailable('unavailable');
        }

        $today = now()->startOfDay();
        $capped = AssistantUsage::query()->where('created_at', '>=', $today)->where('status', '!=', 'capped')->where('is_test', false)->where('purpose', 'turn')->count() >= (int) config('ai.caps.turns_per_restaurant_per_day')
            || AssistantMessage::query()->where('role', 'guest')->where('created_at', '>=', $today)
                ->whereIn('conversation_id', AssistantConversation::query()->where('guest_id', $guest->id)->select('id'))->count() >= (int) config('ai.caps.turns_per_guest_per_day');
        if ($capped) {
            AssistantUsage::create(['status' => 'capped']);

            return response()->json(['error' => 'assistant_capped', 'kind' => 'capped', 'message' => 'The assistant has reached its limit for today. You can still use the menu.'], 429);
        }

        $conversation = $this->current($request) ?? AssistantConversation::create([
            'dining_table_id' => $table->id, 'guest_id' => $guest->id, 'client_session' => $this->chatSession($request), 'locale' => $data['locale'] ?? 'en', 'last_active_at' => now(),
        ]);
        $locale = $data['locale'] ?? $conversation->locale;
        if (str_contains((string) $request->header('Accept'), 'text/event-stream')) {
            return $this->stream(fn (\Closure $emit) => $this->turns->run($conversation, $data['message'], $locale, $config, $version, $guest, $emit), $conversation);
        }
        $result = $this->turns->run($conversation, $data['message'], $locale, $config, $version, $guest);
        if (! $result['ok']) {
            return $this->unavailable($result['kind']);
        }

        return response()->json(['message' => $this->payload->one($conversation, $result['reply']), 'cart_changed' => $result['cart_changed']]);
    }

    /** The guest's tap on Confirm or Cancel. */
    public function act(Request $request, string $token, string $action): JsonResponse
    {
        $data = $request->validate(['decision' => ['required', 'in:confirm,cancel']]);
        $conversation = $this->current($request);
        abort_if($conversation === null, 404);
        $language = $conversation->memory['language'] ?? 'en';
        $result = $this->cart->resolve($conversation, $action, $data['decision'] === 'confirm', $request->attributes->get('tableGuest'), $language);
        $reply = AssistantMessage::create([
            'conversation_id' => $conversation->id, 'role' => 'assistant', 'text' => $result['text'],
            'events' => ['action' => $result['status'], 'changes' => $result['changes']],
        ]);

        return response()->json(['status' => $result['status'], 'message' => $this->payload->one($conversation, $reply), 'cart_changed' => $result['cart_changed']]);
    }

    /**
     * "delta" events carry checked sentences as they are ready; one "done" (the saved message) or
     * "error" event ends the stream. A stream that ends without either is incomplete.
     */
    private function stream(\Closure $run, AssistantConversation $conversation): StreamedResponse
    {
        $context = app(TenantContext::class);
        $restaurant = $context->get();

        return response()->stream(function () use ($run, $conversation, $context, $restaurant) {
            // A guest who leaves must not cut a cart change in half; the turn ends by itself.
            ignore_user_abort(true);
            $send = function (string $event, array $data): void {
                echo "event: $event\ndata: ".json_encode($data, JSON_UNESCAPED_UNICODE)."\n\n";
                $this->flush();
            };
            $context->runAs($restaurant, function () use ($run, $conversation, $send) {
                try {
                    $result = $run(function (string $text) use ($send): void {
                        if ($text === '') {
                            echo ":\n\n";
                            $this->flush();

                            return;
                        }
                        $send('delta', ['text' => $text]);
                    });
                } catch (\Throwable $e) {
                    report($e);
                    $result = ['ok' => false, 'kind' => 'error'];
                }
                $result['ok']
                    ? $send('done', ['message' => $this->payload->one($conversation, $result['reply']), 'cart_changed' => $result['cart_changed']])
                    : $send('error', ['kind' => $result['kind'], 'message' => self::UNAVAILABLE]);
            });
        }, 200, ['Content-Type' => 'text/event-stream', 'Cache-Control' => 'no-cache, no-transform', 'X-Accel-Buffering' => 'no']);
    }

    private function flush(): void
    {
        if (! app()->runningUnitTests()) {
            if (ob_get_level() > 0) {
                ob_flush();
            }
            flush();
        }
    }

    private function unavailable(string $kind): JsonResponse
    {
        return response()->json(['error' => 'assistant_unavailable', 'kind' => $kind, 'message' => self::UNAVAILABLE], 503);
    }

    /**
     * This tab's chat. It ends when the tab is closed (a new tab sends a new X-Chat-Session), after the
     * idle limit, or once the table's bill has been paid.
     */
    private function current(Request $request): ?AssistantConversation
    {
        $session = $this->chatSession($request);
        $conversation = AssistantConversation::query()->where('kind', 'guest')->where('guest_id', $request->attributes->get('tableGuest')->id)
            ->when($session !== null, fn ($q) => $q->where('client_session', $session))
            ->where('last_active_at', '>=', now()->subHours((int) config('ai.conversation_hours')))->latest('id')->first();

        return $conversation && ! $this->billPaidSince($conversation) ? $conversation : null;
    }

    private function chatSession(Request $request): ?string
    {
        $value = (string) $request->header('X-Chat-Session');

        return preg_match('/^[A-Za-z0-9-]{8,40}$/', $value) === 1 ? $value : null;
    }

    private function billPaidSince(AssistantConversation $c): bool
    {
        $atTable = TableSession::query()->where('dining_table_id', $c->dining_table_id);

        return (clone $atTable)->where('closed_at', '>=', $c->created_at)->exists()
            || Payment::query()->where('status', 'Paid')->where('paid_at', '>=', $c->created_at)
                ->whereIn('table_session_id', $atTable->select('id'))->exists();
    }
}
