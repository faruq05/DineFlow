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
    // Older messages are covered by the memory and the summary.
    private const RECENT = 14;

    private const BUDGET_CHARS = 5000;

    private const CARDS = 6;

    public function __construct(private TenantContext $context, private AiClient $ai, private Tools $tools, private CartActions $cart, private Summarizer $summarizer) {}

    /**
     * @param  array<string, mixed>  $config
     * @param  (\Closure(string): void)|null  $emit  set to stream: called with each checked piece of the reply
     * @return array{ok: true, reply: AssistantMessage, cart_changed: bool}|array{ok: false, kind: string, detail?: string}
     */
    public function run(AssistantConversation $conversation, string $message, string $locale, array $config, ?int $version, ?TableGuest $guest, ?\Closure $emit = null): array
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
            if ($emit !== null) {
                $emit($result['text']);
            }

            return ['ok' => true, 'reply' => $this->reply($conversation, $result['text'], null, ['action' => $result['status'], 'changes' => $result['changes'], 'language' => $language]), 'cart_changed' => $result['cart_changed']];
        }
        // Anything else withdraws the earlier proposal, so a later "yes" cannot apply a stale one.
        $conversation->update(['memory' => $memory, 'pending' => null]);

        $dishes = $this->tools->dishes();
        // "Ok then" after several dishes names none of them: ask, instead of leaving the model to guess.
        $choices = Confirmation::classify($message) === 'yes' ? $this->cart->justShown($conversation, $dishes) : [];
        if (count($choices) > 1) {
            $this->guestMessage($conversation, $message);
            $text = Replies::get('which', $language, implode(', ', $choices));
            if ($emit !== null) {
                $emit($text);
            }

            return ['ok' => true, 'reply' => $this->reply($conversation, $text, null, ['language' => $language, 'asked_which' => true]), 'cart_changed' => false];
        }
        if (SpiceQuestion::needed($message, $dishes, $memory)) {
            // Nothing on the menu records heat: ask the guest, and list no dishes.
            $memory['open_question'] = 'spice';
            $conversation->update(['memory' => $memory]);
            $this->guestMessage($conversation, $message);
            $text = Replies::get('spice_ask', $language);
            if ($emit !== null) {
                $emit($text);
            }

            return ['ok' => true, 'reply' => $this->reply($conversation, $text, null, ['language' => $language, 'asked_spice' => true]), 'cart_changed' => false];
        }
        if (($known = DishQuestion::answer($message, $dishes, $language)) !== null) {
            $this->guestMessage($conversation, $message);
            if ($emit !== null) {
                $emit($known['text']);
            }
            $cards = [['type' => 'cards', 'item_ids' => [$known['item_id']]]];

            return ['ok' => true, 'reply' => $this->reply($conversation, $known['text'], $cards, ['language' => $language]), 'cart_changed' => false];
        }
        $payload = [
            'locale' => $locale,
            'restaurant_name' => $tenant->name,
            'history' => $this->history($conversation),
            'message' => $message,
            'settings' => $config,
            'context' => $this->about($this->facts($conversation, $memory, $language, $dishes), $config) + ['menu' => MenuContext::for($dishes, $message, $memory, $tenant->currency)],
        ];
        $this->guestMessage($conversation, $message);

        $turn = (string) Str::ulid();
        Tools::startTurn($turn, $message);
        $payload['envelope'] = AiEnvelope::issue($conversation, $turn);

        $started = microtime(true);
        $ttft = null;
        $send = $emit === null ? null : function (string $text) use ($emit, $started, &$ttft) {
            $ttft ??= (int) round((microtime(true) - $started) * 1000);
            $emit($text);
        };
        $builder = new ReplyBuilder(
            function () use ($conversation, $turn) {
                $waiting = $conversation->refresh()->pending;

                $state = Tools::turnState($turn);

                return ['done' => $state['done'], 'waiting' => $waiting === null ? null : $this->cart->describe($waiting), 'ask' => $state['ask']];
            },
            fn () => $this->amounts($conversation, $dishes, $message),
            $dishes, $language, (int) config('ai.quick_minutes'), $send, trim(($config['announcements'] ?? '').' '.($config['announcements_bn'] ?? '')), $message,
        );

        $streamed = false;
        $result = $emit === null ? $this->ai->turn($payload) : $this->ai->stream($payload, function (string $delta) use ($builder, $emit, &$streamed) {
            $streamed = true;
            // An empty piece means a tool has just run.
            $delta === '' ? $builder->announce() : $builder->push($delta);
            // Writing nothing is how PHP learns that the guest has left.
            $emit('');

            return connection_aborted() === 0;
        });
        $latency = (int) round((microtime(true) - $started) * 1000);
        $conversation->refresh();
        ['done' => $done, 'ask' => $asked] = Tools::turnState($turn);

        $usageRow = ['conversation_id' => $conversation->id, 'latency_ms' => $latency, 'config_version' => $version, 'is_test' => $conversation->isPlayground()];
        if (! $result['ok']) {
            AssistantUsage::create($usageRow + ['status' => $result['kind'], 'error_detail' => Str::limit((string) ($result['detail'] ?? ''), 290, '') ?: null]);
            Log::warning('assistant turn failed', ['tenant' => $tenant->id, 'kind' => $result['kind'], 'latency_ms' => $latency]);
            $conversation->update(['pending' => null]);
            Tools::endTurn($turn);
            // The cart did change, or the server has a question: the guest hears it, whatever the model did next.
            $owed = $done !== [] ? Replies::get('done', $language, implode('; ', $done))
                : ($asked !== [] ? Replies::get('which', $language, implode(', ', $asked)) : null);
            if ($owed !== null) {
                $text = $owed;
                if ($emit !== null) {
                    // Only what the guest has not already read.
                    $emit($ttft === null ? $text : '');
                }

                return ['ok' => true, 'reply' => $this->reply($conversation, $text, null, ['language' => $language, 'asked_which' => $asked !== []]), 'cart_changed' => $done !== [] && ! $conversation->isPlayground()];
            }

            return ['ok' => false, 'kind' => $result['kind'], 'detail' => $result['detail'] ?? null];
        }

        if (! $streamed) {
            $builder->push($result['text']);
        }
        ['text' => $text, 'removed' => $removed] = $builder->finish();
        Tools::endTurn($turn);

        $cards = $this->cards($conversation, $text, $message, $dishes, $done);
        $conversation->update(['memory' => Memory::suggested($conversation->memory, $cards), 'last_active_at' => now()]);

        $calls = $result['tool_calls'];
        $ok = count(array_filter($calls, fn ($t) => $t['ok'] ?? false));
        $usage = $result['usage'];
        $timing = $result['timing'];
        AssistantUsage::create($usageRow + [
            'provider' => $usage['provider'] ?? null, 'model' => $usage['model'] ?? null,
            'input_tokens' => (int) ($usage['inputTokens'] ?? 0), 'output_tokens' => (int) ($usage['outputTokens'] ?? 0), 'tokens_estimated' => (bool) ($usage['estimated'] ?? false),
            'status' => 'ok', 'tool_ok' => $ok, 'tool_failed' => count($calls) - $ok, 'guarded' => count($removed),
            'ttft_ms' => $ttft, 'provider_ms' => $timing['providerMs'] ?? null, 'model_calls' => (int) ($timing['modelCalls'] ?? 0),
            'timeouts' => (int) ($timing['timeouts'] ?? 0), 'fallback' => (bool) ($timing['fallback'] ?? false),
        ]);

        $meta = ['tools' => $calls, 'removed' => $removed, 'language' => $language, 'asked_which' => $asked !== []];
        if ($conversation->isPlayground()) {
            $meta += ['context' => $payload, 'model' => $usage, 'raw_text' => $result['text'], 'latency_ms' => $latency];
        }
        $reply = $this->reply($conversation, $text, $cards === [] ? null : [['type' => 'cards', 'item_ids' => $cards]], $meta);

        $this->summarizer->later($conversation);

        return ['ok' => true, 'reply' => $reply, 'cart_changed' => $done !== [] && ! $conversation->isPlayground()];
    }

    /**
     * A card for every menu dish the reply names. Left out: dishes just put in the cart or waiting to
     * be, ones the guest turned down, and ones still on screen from the last few replies (unless the
     * guest names them again).
     *
     * @param  list<array<string, mixed>>  $dishes
     * @param  list<string>  $done
     * @return list<string>
     */
    private function cards(AssistantConversation $c, string $text, string $message, array $dishes, array $done): array
    {
        $skip = $c->memory['rejected'] ?? [];
        foreach (DishMentions::in(implode(' ', $done), $dishes) as $d) {
            $skip[] = $d['id'];
        }
        foreach ($c->pending['changes'] ?? [] as $change) {
            $skip[] = $change['item_id'];
        }
        $recent = AssistantMessage::query()->where('conversation_id', $c->id)->where('role', 'assistant')->orderByDesc('id')->limit(3)->get();
        $before = $recent->map(fn (AssistantMessage $m) => collect($m->blocks ?? [])->where('type', 'cards')->pluck('item_ids')->flatten()->all())
            ->first(fn (array $ids) => $ids !== []) ?? [];
        $asked = array_column(DishMentions::in($message, $dishes), 'id');
        $skip = array_merge($skip, array_diff([...$before, ...array_column($this->cart->lines($c, $dishes), 'item_id')], $asked));

        $ids = array_column(array_filter(DishMentions::in($text, $dishes), fn ($d) => $d['available']), 'id');

        return array_slice(array_values(array_diff($ids, $skip)), 0, self::CARDS);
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
            // A list in an earlier reply would be copied by the next model, so it goes back as sentences.
            $text = Str::limit($m->role === 'assistant' ? ReplyBuilder::flat($m->text) : $m->text, 1500, '');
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
            if ($d['was'] !== null) {
                $out[] = $d['was'];
            }
            foreach ($d['options'] as $option) {
                foreach ($option['choices'] as $choice) {
                    $out[] = $choice['price_minor'];
                    $out[] = $choice['was_minor'] ?? $choice['price_minor'];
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

    /**
     * The owner's announcements and policies travel with the restaurant's own details.
     *
     * @param  array<string, mixed>  $facts
     * @param  array<string, mixed>  $config
     * @return array<string, mixed>
     */
    private function about(array $facts, array $config): array
    {
        // A guest reading Bangla gets the owner's Bangla wording when there is one.
        $bangla = ($facts['language'] ?? '') === 'bn';
        foreach (['announcements', 'policies'] as $key) {
            $text = ($bangla ? ($config[$key.'_bn'] ?? '') : '') ?: ($config[$key] ?? '');
            $facts['restaurant'] += array_filter([$key => $text]);
        }

        return $facts;
    }
}
