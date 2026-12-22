<?php

namespace App\Modules\Assistant;

use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use App\Modules\Ordering\CartPricer;
use App\Modules\Ordering\Guests\TableGuest;
use App\Modules\Ordering\Models\CartLine;
use App\Modules\Ordering\TableCartService;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Every cart change the AI waiter makes happens here. An order in the guest's own words (OrderIntent)
 * is applied at once; removals, reductions and unclear messages wait for the guest to confirm.
 * Playground conversations use a test cart kept on the conversation itself.
 */
final class CartActions
{
    private const MINUTES = 10;

    private const WORD_NUMBERS = ['one' => 1, 'two' => 2, 'three' => 3, 'four' => 4, 'five' => 5, 'six' => 6, 'ek' => 1, 'dui' => 2, 'tin' => 3, 'char' => 4, 'pach' => 5];

    public function __construct(private TenantContext $context, private CartPricer $pricer, private TableCartService $carts) {}

    /**
     * This guest's own lines.
     *
     * @param  list<array<string, mixed>>  $dishes
     * @return list<array{line_id: string, item_id: string, name: string, qty: int, choices: array<string, list<string>>}>
     */
    public function lines(AssistantConversation $c, array $dishes): array
    {
        $names = array_column($dishes, 'name', 'id');
        $rows = $c->isPlayground()
            ? ($c->test_cart ?? [])
            : CartLine::query()->where('dining_table_id', $c->dining_table_id)->where('guest_id', $c->guest_id)->orderBy('id')->get()
                ->map(fn (CartLine $l) => ['line_id' => $l->public_id, 'item_id' => $l->item_public_id, 'qty' => $l->qty, 'choices' => $l->choices ?? []])->all();

        return array_values(array_map(fn ($r) => [
            'line_id' => $r['line_id'], 'item_id' => $r['item_id'], 'name' => $names[$r['item_id']] ?? 'Removed dish', 'qty' => $r['qty'], 'choices' => $r['choices'] ?? [],
        ], $rows));
    }

    /**
     * Checks a proposed change and stores it as pending. Nothing is written to any cart.
     *
     * @param  list<mixed>  $items
     * @param  list<array<string, mixed>>  $dishes
     * @return array{ok: true, pending: array<string, mixed>}|array{ok: false, error: string, reason: string}
     */
    public function propose(AssistantConversation $c, array $items, array $dishes, string $message): array
    {
        $fail = fn (string $error, string $reason) => ['ok' => false, 'error' => $error, 'reason' => $reason];
        if ($items === [] || count($items) > 10) {
            return $fail('invalid', 'Give between 1 and 10 changes.');
        }
        $byId = array_column($dishes, null, 'id');
        $lines = array_column($this->lines($c, $dishes), null, 'line_id');
        $changes = [];
        foreach ($items as $item) {
            $item = (array) $item;
            $qty = (int) ($item['qty'] ?? -1);
            $action = $item['action'] ?? null;
            $note = trim(mb_substr((string) ($item['note'] ?? ''), 0, 200));
            if ($action === 'note') {
                $line = $lines[$item['line_id'] ?? ''] ?? null;
                if ($line === null || $note === '') {
                    return $fail('not_found', 'Give the cart line and the guest\'s request in their words.');
                }
                $changes[] = ['op' => 'note', 'line_id' => $line['line_id'], 'item_id' => $line['item_id'], 'name' => $line['name'], 'note' => $note];

                continue;
            }
            if ($action === 'set_quantity') {
                $line = $lines[$item['line_id'] ?? ''] ?? null;
                if ($line === null) {
                    return $fail('not_found', 'That line is not in this guest\'s cart. Call get_my_cart first.');
                }
                if ($qty < 0 || $qty > 20) {
                    return $fail('invalid', 'The quantity must be from 0 to 20.');
                }
                $changes[] = ['op' => 'set', 'line_id' => $line['line_id'], 'item_id' => $line['item_id'], 'name' => $line['name'], 'from' => $line['qty'], 'qty' => $qty];

                continue;
            }
            $dish = $byId[$item['item_id'] ?? ''] ?? null;
            if ($action !== 'add' || $dish === null || ! $dish['available']) {
                return $fail('not_found', 'That dish is not on the menu or not available.');
            }
            if ($qty < 1 || $qty > 20) {
                return $fail('invalid', 'The quantity must be from 1 to 20.');
            }
            if (MenuSearch::namesSeveral($dishes, $dish, $message)) {
                return $fail('ambiguous', 'The guest\'s words match more than one dish. Ask which one they mean; do not choose.');
            }
            $choices = (array) ($item['choices'] ?? []);
            try {
                $priced = $this->pricer->price([['item_id' => $dish['id'], 'qty' => $qty, 'choices' => $choices]])[0];
            } catch (ValidationException $e) {
                return $fail('invalid', collect($e->errors())->flatten()->first().' Ask the guest.');
            }
            $changes[] = ['op' => 'add', 'item_id' => $dish['id'], 'name' => $dish['name'], 'qty' => $qty, 'choices' => $choices, 'note' => $note === '' ? null : $note, 'unit_minor' => $priced['unit'], 'labels' => array_column($priced['choices'], 'label')];
        }
        $asked = self::askedCount($message);
        $adds = count(array_unique(array_column(array_filter($changes, fn ($x) => $x['op'] === 'add'), 'item_id')));
        if ($asked !== null && $adds > 0 && $asked !== $adds) {
            return $fail('count_mismatch', "The guest asked for $asked dishes but this is $adds. Ask which dishes they want; do not guess or drop any.");
        }
        $pending = ['id' => (string) Str::ulid(), 'changes' => $changes, 'expires_at' => now()->addMinutes(self::MINUTES)->timestamp];
        $c->update(['pending' => $pending]);

        return ['ok' => true, 'pending' => $pending];
    }

    /**
     * Applies a change the guest asked for, or keeps it for them to confirm.
     *
     * @param  list<mixed>  $items
     * @param  list<array<string, mixed>>  $dishes
     * @return array{ok: true, applied: bool, what: string}|array{ok: false, error: string, reason: string, ask?: list<string>}
     */
    public function change(AssistantConversation $c, array $items, array $dishes, string $message, ?TableGuest $guest): array
    {
        $proposed = $this->propose($c, $items, $dishes, $message);
        if (! $proposed['ok']) {
            return $proposed;
        }
        $pending = $proposed['pending'];
        $kept = self::followTheirPart($pending['changes'], $message);
        if ($kept === []) {
            $c->update(['pending' => null]);

            return ['ok' => false, 'error' => 'not_asked', 'reason' => 'The guest did not ask for this change. Change nothing and do not ask them to confirm; just answer what they said.'];
        }
        $pending['changes'] = $kept;
        $c->update(['pending' => $pending]);
        $last = AssistantMessage::query()->where('conversation_id', $c->id)->where('role', 'assistant')->orderByDesc('id')->first();
        $choices = self::pointsAtOneOfSeveral($last, $dishes, $message);
        if ($choices !== [] && array_filter($pending['changes'], fn ($x) => $x['op'] === 'add') !== []) {
            $c->update(['pending' => null]);

            return ['ok' => false, 'error' => 'ambiguous', 'reason' => 'The app is asking the guest which dish they mean. Add nothing.', 'ask' => $choices];
        }
        // Naming a dish in answer to "which one?" is the order.
        $answered = ($last->events['asked_which'] ?? false) && DishMentions::in($message, $dishes) !== [] && ! str_contains($message, '?');
        // A kitchen note changes no quantity; it only needs the guest not to have said no.
        $quantities = array_filter($pending['changes'], fn ($x) => $x['op'] !== 'note');
        $increases = array_filter($quantities, fn ($x) => $x['op'] === 'add' || $x['qty'] > $x['from']);
        $reduces = count($increases) !== count($quantities);
        $held = $quantities === [] ? Confirmation::classify($message) === 'no'
            : ($reduces ? ! OrderIntent::isRemoval($message) : (! $answered && OrderIntent::isHeld($message)));
        // Naming a dish after "how hot do you like it?" is an answer about taste, not an order.
        $held = $held || (! $reduces && ($last->events['asked_spice'] ?? false) && ! OrderIntent::isOrder($message));
        if ($held) {
            $c->update(['pending' => null]);

            return ['ok' => false, 'error' => 'not_asked', 'reason' => 'The guest did not ask for this change. Change nothing and do not ask them to confirm; just answer what they said.'];
        }
        $done = $this->resolve($c, $pending['id'], true, $guest, $c->memory['language'] ?? 'en');
        if ($done['status'] !== 'done') {
            return ['ok' => false, 'error' => 'invalid', 'reason' => $done['text']];
        }

        return ['ok' => true, 'applied' => true, 'what' => $this->describe($pending, true)];
    }

    /**
     * A dish follows the part of the message that names it: "Biryani dao, cha na" adds the biryani and
     * never the tea. A change its own part contradicts is dropped; a part with no clear intent keeps it.
     *
     * @param  list<array<string, mixed>>  $changes
     * @return list<array<string, mixed>>
     */
    private static function followTheirPart(array $changes, string $message): array
    {
        return array_values(array_filter($changes, function (array $x) use ($message): bool {
            if ($x['op'] === 'note') {
                return true;
            }
            $part = OrderIntent::forDish($message, $x['name']);
            $increase = $x['op'] === 'add' || $x['qty'] > $x['from'];

            return $part === null || $part === 'none' || ($part !== 'hold' && ($increase ? $part === 'add' : $part === 'remove'));
        }));
    }

    /**
     * When the guest names no dish, only "that" or "it", and the last suggestions were several: their
     * names. Otherwise empty.
     *
     * @param  list<array<string, mixed>>  $dishes
     * @return list<string>
     */
    private static function pointsAtOneOfSeveral(?AssistantMessage $last, array $dishes, string $message): array
    {
        if (preg_match('/\b(that|it|this|oita|oi ta|eta|ota|sheta)\b|ওটা|এটা|সেটা/iu', $message) !== 1
            || preg_match('/\b(all|both|those|them)\b|সব|দুটোই/iu', $message) === 1
            || array_filter(MenuSearch::words($message), fn ($w) => array_filter($dishes, fn ($d) => in_array($w, MenuSearch::words($d['name']), true)) !== []) !== []) {
            return [];
        }
        $names = self::cardNames($last, $dishes);

        return count($names) > 1 ? $names : [];
    }

    /**
     * The dishes on the cards under the last reply.
     *
     * @param  list<array<string, mixed>>  $dishes
     * @return list<string>
     */
    public function justShown(AssistantConversation $c, array $dishes): array
    {
        return self::cardNames(AssistantMessage::query()->where('conversation_id', $c->id)->where('role', 'assistant')->orderByDesc('id')->first(), $dishes);
    }

    /**
     * @param  list<array<string, mixed>>  $dishes
     * @return list<string>
     */
    private static function cardNames(?AssistantMessage $last, array $dishes): array
    {
        $ids = collect($last->blocks ?? [])->where('type', 'cards')->pluck('item_ids')->flatten()->all();

        return array_values(array_intersect_key(array_column($dishes, 'name', 'id'), array_flip($ids)));
    }

    /** "three items", "3 dishes": how many different dishes the guest asked for, if they said. */
    private static function askedCount(string $message): ?int
    {
        $text = strtr(mb_strtolower($message), ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9']);
        if (preg_match('/\b(\d{1,2}|one|two|three|four|five|six|ek|dui|tin|char|pach)\s*(ta\s+|ti\s+|টা\s+)?(different\s+)?(items?|dishes|things|khabar|আইটেম|খাবার)/u', $text, $m)) {
            return self::WORD_NUMBERS[$m[1]] ?? (int) $m[1];
        }

        return null;
    }

    /** @param array<string, mixed> $pending */
    public function describe(array $pending, bool $done = false): string
    {
        $currency = $this->context->get()->currency;
        [$add, $change, $remove] = $done ? ['added', 'changed', 'removed'] : ['add', 'change', 'remove'];
        $parts = array_map(function (array $x) use ($currency, $add, $change, $remove) {
            if ($x['op'] === 'note') {
                return "kitchen note “{$x['note']}” on {$x['name']} (the kitchen cannot promise it)";
            }
            if ($x['op'] === 'set') {
                return $x['qty'] === 0 ? "$remove {$x['name']}" : "$change {$x['name']} from {$x['from']} to {$x['qty']}";
            }
            $labels = $x['labels'] === [] ? '' : ' ('.implode(', ', $x['labels']).')';

            $note = empty($x['note']) ? '' : ", kitchen note “{$x['note']}” (the kitchen cannot promise it)";

            return "$add {$x['qty']} × {$x['name']}$labels, $currency ".number_format($x['unit_minor'] * $x['qty'] / 100, 2).$note;
        }, $pending['changes']);

        return implode('; ', $parts);
    }

    /**
     * Applies or drops the pending change. All of it happens or none of it does.
     *
     * @return array{status: 'done'|'cancelled'|'expired'|'failed', text: string, cart_changed: bool, changes: list<array<string, mixed>>}
     */
    public function resolve(AssistantConversation $c, string $pendingId, bool $confirm, ?TableGuest $guest, string $language): array
    {
        return DB::transaction(function () use ($c, $pendingId, $confirm, $guest, $language) {
            // Locked so two taps cannot apply the same change twice.
            $row = AssistantConversation::query()->lockForUpdate()->findOrFail($c->id);
            $pending = $row->pending;
            $result = fn (string $status, string $text, bool $changed = false) => ['status' => $status, 'text' => $text, 'cart_changed' => $changed, 'changes' => $pending['changes'] ?? []];
            if ($pending === null || $pending['id'] !== $pendingId || $pending['expires_at'] < now()->timestamp) {
                return $result('expired', Replies::get('expired', $language));
            }
            $row->pending = null;
            if (! $confirm) {
                $row->save();
                $c->refresh();

                return $result('cancelled', Replies::get('cancelled', $language));
            }
            try {
                DB::transaction(function () use ($row, $guest, $pending) {
                    $row->isPlayground() ? $this->applyToTestCart($row, $pending['changes']) : $this->applyToCart($row, $guest, $pending['changes']);
                });
            } catch (ValidationException $e) {
                $row->save();
                $c->refresh();

                return $result('failed', Replies::get('failed', $language, (string) collect($e->errors())->flatten()->first()));
            }
            $row->save();
            $c->refresh();

            return $result('done', Replies::get('done', $language, $this->describe($pending, true)), ! $row->isPlayground());
        });
    }

    /** @param list<array<string, mixed>> $changes */
    private function applyToCart(AssistantConversation $c, ?TableGuest $guest, array $changes): void
    {
        abort_if($guest === null || $guest->id !== $c->guest_id, 403);
        foreach ($changes as $x) {
            if ($x['op'] === 'add') {
                $this->carts->add($c->dining_table_id, $guest, ['item_id' => $x['item_id'], 'qty' => $x['qty'], 'choices' => $x['choices'], 'note' => $x['note'] ?? null]);

                continue;
            }
            $line = CartLine::query()->where('dining_table_id', $c->dining_table_id)->where('guest_id', $guest->id)->where('public_id', $x['line_id'])->first();
            if ($line === null) {
                throw ValidationException::withMessages(['cart' => 'That item is no longer in your cart.']);
            }
            if ($x['op'] === 'note') {
                $line->update(['note' => $x['note']]);
            } else {
                $x['qty'] === 0 ? $line->delete() : $line->update(['qty' => $x['qty']]);
            }
        }
    }

    /** @param list<array<string, mixed>> $changes */
    private function applyToTestCart(AssistantConversation $c, array $changes): void
    {
        $cart = $c->test_cart ?? [];
        foreach ($changes as $x) {
            if ($x['op'] === 'add') {
                $this->pricer->price([$x]);
                $same = null;
                foreach ($cart as $i => $line) {
                    if ($line['item_id'] === $x['item_id'] && $line['choices'] == $x['choices']) {
                        $same = $i;
                    }
                }
                if ($same === null) {
                    $cart[] = ['line_id' => (string) Str::ulid(), 'item_id' => $x['item_id'], 'qty' => $x['qty'], 'choices' => $x['choices']];
                } else {
                    $cart[$same]['qty'] = min(20, $cart[$same]['qty'] + $x['qty']);
                }

                continue;
            }
            $set = $x['op'] === 'note' ? ['note' => $x['note']] : ['qty' => $x['qty']];
            $cart = array_map(fn ($l) => $l['line_id'] === $x['line_id'] ? $set + $l : $l, $cart);
            $cart = array_filter($cart, fn ($l) => $l['qty'] > 0);
        }
        $c->test_cart = array_values($cart);
    }
}
