<?php

namespace App\Modules\Assistant;

use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use App\Modules\Assistant\Models\AssistantUsage;
use App\Modules\Ordering\Guests\TableGuest;
use App\Support\Ai\AiClient;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * One message from a guest (or the owner in the playground): a typed yes or no is handled here
 * without the model; otherwise the context is built, the model asked, and its reply checked.
 */
class TurnRunner
{
    private const RECENT = 24;

    private const BUDGET_CHARS = 9000;

    public function __construct(private TenantContext $context, private AiClient $ai, private Tools $tools, private CartActions $cart, private Summarizer $summarizer) {}

    /**
     * @param  array<string, mixed>  $config
     * @return array{ok: true, reply: AssistantMessage, cart_changed: bool}|array{ok: false, kind: string, detail?: string}
     */
    public function run(AssistantConversation $conversation, string $message, string $locale, array $config, ?int $version, ?TableGuest $guest): array
    {
        $tenant = $this->context->get();
        $memory = ($conversation->memory ?? []) + Memory::blank();
        $language = $config['language'] === 'restaurant' ? ($tenant->locale === 'bn' ? 'bn' : 'en') : Language::detect($message, $memory['language']);
        $memory['language'] = $language;
        $memory['turn']++;

        $pending = $conversation->pending;
        if ($pending !== null && ($answer = Confirmation::classify($message)) !== null) {
            $conversation->update(['memory' => $memory]);
            $this->guestMessage($conversation, $message);
            $result = $this->cart->resolve($conversation, $pending['id'], $answer === 'yes', $guest, $language);

            return ['ok' => true, 'reply' => $this->reply($conversation, $result['text'], null, ['action' => $result['status'], 'changes' => $result['changes'], 'language' => $language]), 'cart_changed' => $result['cart_changed']];
        }
        // Anything else withdraws the earlier proposal, so a later "yes" cannot apply a stale one.
        $conversation->update(['memory' => $memory, 'pending' => null]);

        $dishes = $this->tools->dishes();
        $payload = [
            'locale' => $locale,
            'restaurant_name' => $tenant->name,
            'history' => $this->history($conversation),
            'message' => $message,
            'settings' => $config,
            'context' => $this->facts($conversation, $memory, $language, $dishes),
        ];
        $this->guestMessage($conversation, $message);

        $turn = (string) Str::ulid();
        Tools::startTurn($turn, $message);
        $started = microtime(true);
        $result = $this->ai->turn(['envelope' => AiEnvelope::issue($conversation, $turn)] + $payload);
        $latency = (int) round((microtime(true) - $started) * 1000);
        $events = Tools::turnEvents($turn);
        $conversation->refresh(); // tools may have written memory or a proposal

        $usageRow = ['conversation_id' => $conversation->id, 'latency_ms' => $latency, 'config_version' => $version, 'is_test' => $conversation->isPlayground()];
        if (! $result['ok']) {
            AssistantUsage::create($usageRow + ['status' => $result['kind'], 'error_detail' => Str::limit((string) ($result['detail'] ?? ''), 290, '') ?: null]);
            Log::warning('assistant turn failed', ['tenant' => $tenant->id, 'kind' => $result['kind'], 'latency_ms' => $latency]);
            $conversation->update(['pending' => null]);

            return ['ok' => false, 'kind' => $result['kind'], 'detail' => $result['detail'] ?? null];
        }

        if ($conversation->pending !== null) {
            // The server's words, not the model's, for anything about to change the cart.
            $text = Replies::get('confirm', $language, $this->cart->describe($conversation->pending));
            $removed = [];
        } else {
            ['text' => $text, 'removed' => $removed] = ReplyGuard::check(
                $result['text'] !== '' ? $result['text'] : Replies::get('empty', $language), $this->amounts($conversation, $dishes, $message), $language);
        }

        $shown = $events['shown'];
        $named = array_column(array_filter($dishes, fn ($d) => mb_stripos($text, $d['name']) !== false), 'id');
        $conversation->update(['memory' => Memory::suggested($conversation->memory, [...$shown, ...$named]), 'last_active_at' => now()]);

        $calls = $result['tool_calls'];
        $ok = count(array_filter($calls, fn ($t) => $t['ok'] ?? false));
        $usage = $result['usage'];
        AssistantUsage::create($usageRow + [
            'provider' => $usage['provider'] ?? null, 'model' => $usage['model'] ?? null,
            'input_tokens' => (int) ($usage['inputTokens'] ?? 0), 'output_tokens' => (int) ($usage['outputTokens'] ?? 0),
            'status' => 'ok', 'tool_ok' => $ok, 'tool_failed' => count($calls) - $ok, 'guarded' => count($removed),
        ]);

        $meta = ['tools' => $calls, 'removed' => $removed, 'language' => $language];
        if ($conversation->isPlayground()) {
            $meta += ['context' => $payload, 'model' => $usage, 'raw_text' => $result['text'], 'latency_ms' => $latency];
        }
        $reply = $this->reply($conversation, $text, $shown === [] || $conversation->pending !== null ? null : [['type' => 'cards', 'item_ids' => $shown]], $meta);

        $this->summarizer->later($conversation);

        return ['ok' => true, 'reply' => $reply, 'cart_changed' => false];
    }

    /** A retry after a failure repeats the same words; they are stored once. */
    private function guestMessage(AssistantConversation $c, string $text): void
    {
        $last = AssistantMessage::query()->where('conversation_id', $c->id)->orderByDesc('id')->first();
        if ($last === null || $last->role !== 'guest' || $last->text !== $text) {
            AssistantMessage::create(['conversation_id' => $c->id, 'role' => 'guest', 'text' => $text]);
        }
    }

    private function reply(AssistantConversation $c, string $text, ?array $blocks, array $events): AssistantMessage
    {
        $c->update(['last_active_at' => now()]);

        return AssistantMessage::create(['conversation_id' => $c->id, 'role' => 'assistant', 'text' => $text, 'blocks' => $blocks, 'events' => $events]);
    }

    /** The latest messages that fit the budget, oldest first. Older ones live in the summary and memory. */
    private function history(AssistantConversation $c): array
    {
        $rows = AssistantMessage::query()->where('conversation_id', $c->id)->where('id', '>', (int) $c->summary_upto_id)
            ->orderByDesc('id')->limit(self::RECENT)->get();
        $out = [];
        $used = 0;
        foreach ($rows as $m) {
            $text = Str::limit($m->text, 1500, '');
            $used += mb_strlen($text);
            if ($used > self::BUDGET_CHARS) {
                break;
            }
            array_unshift($out, ['role' => $m->role, 'text' => $text]);
        }

        return $out;
    }

    /** What the model is told about this conversation, all taken from the database. */
    private function facts(AssistantConversation $c, array $memory, string $language, array $dishes): array
    {
        $tenant = $this->context->get();
        $names = array_column($dishes, 'name', 'id');
        $known = fn (array $ids) => array_values(array_filter(array_map(fn ($id) => isset($names[$id]) ? ['id' => $id, 'name' => $names[$id]] : null, $ids)));

        return [
            'language' => $language,
            'restaurant' => array_filter(['currency' => $tenant->currency] + $tenant->profile()),
            'memory' => (object) array_filter([
                'likes' => $memory['likes'], 'dislikes' => $memory['dislikes'], 'diet' => $memory['diet'], 'allergies' => $memory['allergies'],
                'spice' => $memory['spice'], 'mood' => $memory['mood'], 'open_question' => $memory['open_question'],
                'rejected' => $known($memory['rejected']),
            ]),
            'recently_suggested' => $known(array_column($memory['suggested'], 'id')),
            'cart' => array_map(fn ($l) => ['line_id' => $l['line_id'], 'name' => $l['name'], 'qty' => $l['qty']], $this->cart->lines($c, $dishes)),
            'summary' => $c->summary,
        ];
    }

    /** @return list<int> every amount a reply may state */
    private function amounts(AssistantConversation $c, array $dishes, string $message): array
    {
        $out = [];
        $price = array_column($dishes, 'price', 'id');
        foreach ($dishes as $d) {
            $out[] = $d['price'];
            foreach ($d['options'] as $option) {
                foreach ($option['choices'] as $choice) {
                    $out[] = $choice['price_minor'];
                    $out[] = $d['price'] + $choice['price_minor'];
                }
            }
        }
        foreach ($this->cart->lines($c, $dishes) as $line) {
            $out[] = ($price[$line['item_id']] ?? 0) * $line['qty'];
        }
        // A budget the guest mentioned ("under 500") may be repeated back.
        preg_match_all('/\d[\d,]*/', $message, $said);
        foreach ($said[0] as $n) {
            $out[] = (int) str_replace(',', '', $n) * 100;
        }

        return array_values(array_unique($out));
    }
}
