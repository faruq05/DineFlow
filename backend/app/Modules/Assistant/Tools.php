<?php

namespace App\Modules\Assistant;

use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Menu\PublicMenu;
use App\Modules\Ordering\Guests\TableGuest;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;

/**
 * What the AI may ask Laravel to do. Each tool runs inside the envelope's tenant and conversation.
 * Prices, availability, allergens and ownership always come from here, never from the model. The one
 * tool that touches the cart goes through CartActions, which decides whether to apply or to ask.
 * Returns [http status, body]; body is {data} or {error} with a typed error code.
 */
class Tools
{
    public const NAMES = ['search_menu', 'get_dish_details', 'get_restaurant_allergens', 'get_my_cart', 'update_memory', 'change_cart'];

    public function __construct(private TenantContext $context, private PublicMenu $menu, private CartActions $cart) {}

    /**
     * @param  array{conversation: AssistantConversation, turn: string}  $scope
     * @param  array<string, mixed>  $args
     * @return array{0: int, 1: array<string, mixed>}
     */
    public function run(string $name, array $args, array $scope): array
    {
        return match ($name) {
            'search_menu' => $this->searchMenu($args, $scope),
            'get_dish_details' => $this->dishDetails($args),
            'get_restaurant_allergens' => $this->allergens($args),
            'get_my_cart' => [200, ['data' => ['lines' => $this->cart->lines($scope['conversation'], $this->dishes())]]],
            'update_memory' => $this->updateMemory($args, $scope),
            'change_cart' => $this->changeCart($args, $scope),
            default => [404, ['error' => 'not_found']],
        };
    }

    /** Keeps what the guest wrote this turn, for checks the model must not be able to skip. */
    public static function startTurn(string $turn, string $message): void
    {
        Cache::put('ai:turn:'.$turn, ['message' => $message, 'done' => [], 'seen' => [], 'ask' => []], 300);
    }

    /** @return array{message: string, done: list<string>, seen: array<string, array{0: int, 1: array<string, mixed>}>, ask: list<string>} */
    public static function turnState(string $turn): array
    {
        return Cache::get('ai:turn:'.$turn, ['message' => '', 'done' => [], 'seen' => [], 'ask' => []]);
    }

    public static function endTurn(string $turn): void
    {
        Cache::forget('ai:turn:'.$turn);
    }

    /** @return list<array<string, mixed>> every dish of this restaurant, with its category */
    public function dishes(): array
    {
        $out = [];
        foreach ($this->menu->categories($this->context->get()) as $category) {
            foreach ($category['items'] as $item) {
                $out[] = $item + ['category' => $category['name']];
            }
        }

        return $out;
    }

    /** @param array<string, mixed> $d */
    private function brief(array $d): array
    {
        $currency = $this->context->get()->currency;

        return [
            'id' => $d['id'], 'name' => $d['name'], 'name_bn' => $d['name_bn'], 'category' => $d['category'],
            'price_minor' => $d['price'], 'price_text' => $currency.' '.number_format($d['price'] / 100, 2),
            'description' => $d['description'] !== '' ? $d['description'] : null,
            'tags' => $d['tags'], 'has_options' => $d['options'] !== [],
        ] + MenuContext::marks($d, $currency);
    }

    private function searchMenu(array $a, array $scope): array
    {
        $max = isset($a['max_price_minor']) ? (int) $a['max_price_minor'] : null;
        $tags = array_map('mb_strtolower', array_slice((array) ($a['tags'] ?? []), 0, 5));
        $open = array_values(array_filter($this->dishes(), fn ($d) => $d['available']
            && ($max === null || $d['price'] <= $max)
            && array_diff($tags, array_map('mb_strtolower', $d['tags'])) === []));
        $found = MenuSearch::search($open, mb_substr((string) ($a['query'] ?? ''), 0, 120));

        $memory = ($scope['conversation']->memory ?? []) + Memory::blank();
        $recent = array_column($memory['suggested'], 'id');
        $hits = array_values(array_filter($found['hits'], fn ($d) => ! in_array($d['id'], $memory['rejected'], true)));
        $body = ['data' => array_map(fn ($d) => $this->brief($d) + ['already_suggested' => in_array($d['id'], $recent, true)], array_slice($hits, 0, 8))];
        if ($found['match'] === 'fuzzy') {
            $body['note'] = $found['ambiguous']
                ? 'No exact match and several close ones: ask the guest which they mean, do not choose.'
                : 'No exact match; these are the closest. Confirm the dish name with the guest.';
        }

        return [200, $body];
    }

    private function find(?string $id): ?array
    {
        foreach ($this->dishes() as $d) {
            if ($d['id'] === $id) {
                return $d;
            }
        }

        return null;
    }

    private function dishDetails(array $a): array
    {
        $d = $this->find((string) ($a['item_id'] ?? ''));
        if ($d === null) {
            return [404, ['error' => 'not_found']];
        }

        return [200, ['data' => $this->brief($d) + [
            'available' => $d['available'],
            'calories' => $d['calories'],
            'prep_minutes' => $d['prep_minutes'],
            'allergens' => $d['allergens'],
            'allergens_recorded' => $d['allergens'] !== [],
            'options' => array_map(fn ($o) => [
                'id' => $o['id'], 'label' => $o['label'], 'min' => $o['min'], 'max' => $o['max'], 'price_mode' => $o['price_mode'],
                'choices' => array_map(fn ($c) => ['id' => $c['id'], 'label' => $c['label'], 'price_minor' => $c['price_minor']], $o['choices']),
            ], $d['options']),
            'customisation' => $d['options'] === [] ? 'This dish has no options. No change can be offered: say so and suggest asking staff.' : 'Only the listed options can be chosen.',
        ]]];
    }

    private function allergens(array $a): array
    {
        if (isset($a['item_id'])) {
            $d = $this->find((string) $a['item_id']);
            if ($d === null) {
                return [404, ['error' => 'not_found']];
            }

            // Empty means "not recorded", never "none".
            return [200, ['data' => ['item' => $d['name'], 'allergens' => $d['allergens'], 'recorded' => $d['allergens'] !== []]]];
        }
        $names = array_column(array_filter($this->context->get()->allergens(), fn ($x) => $x['enabled']), 'name');

        return [200, ['data' => ['restaurant_allergen_list' => $names]]];
    }

    private function updateMemory(array $a, array $scope): array
    {
        $conversation = $scope['conversation'];
        $next = Memory::apply($conversation->memory, $a, array_column($this->dishes(), 'id'));
        if ($next === null) {
            return [422, ['error' => 'invalid']];
        }
        $conversation->update(['memory' => $next]);

        return [200, ['data' => ['saved' => true]]];
    }

    private function changeCart(array $a, array $scope): array
    {
        $items = array_values((array) ($a['items'] ?? []));
        $state = self::turnState($scope['turn']);
        // The same change asked for twice in one turn happens once.
        $key = md5((string) json_encode($items));
        if (isset($state['seen'][$key])) {
            return $state['seen'][$key];
        }
        $conversation = $scope['conversation'];
        $guest = $conversation->guest_id ? TableGuest::query()->find($conversation->guest_id) : null;
        $result = $this->cart->change($conversation, $items, $this->dishes(), $state['message'], $guest);
        if (! $result['ok']) {
            if (isset($result['ask'])) {
                Cache::put('ai:turn:'.$scope['turn'], ['ask' => $result['ask']] + $state, 300);
            }

            return [422, ['error' => $result['error'], 'reason' => $result['reason']]];
        }
        $answer = [200, ['data' => $result['applied']
            ? ['applied' => $result['what'], 'note' => 'Done. The app tells the guest. Do not ask them to confirm.']
            : ['waiting_for_confirmation' => $result['what'], 'note' => 'Nothing is changed yet. The app asks the guest to confirm.']]];
        if ($result['applied']) {
            $state['done'][] = $result['what'];
        }
        $state['seen'][$key] = $answer;
        Cache::put('ai:turn:'.$scope['turn'], $state, 300);

        return $answer;
    }
}
