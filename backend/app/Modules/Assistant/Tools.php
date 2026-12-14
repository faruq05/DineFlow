<?php

namespace App\Modules\Assistant;

use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Menu\PublicMenu;
use App\Modules\Ordering\Guests\TableGuest;
use App\Modules\Ordering\Models\CartLine;
use App\Modules\Ordering\TableCartService;
use App\Modules\QRManagement\Models\DiningTable;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;

/**
 * What the AI may ask Laravel to do. Each tool runs inside the envelope's tenant, table and guest.
 * Prices, availability, allergens and ownership always come from here, never from the model.
 * Returns [http status, body]; body is {data} or {error} with a typed error code.
 */
class Tools
{
    public const NAMES = ['search_menu', 'get_dish_details', 'get_restaurant_allergens', 'show_items', 'add_to_cart'];

    public function __construct(private TenantContext $context, private PublicMenu $menu, private TableCartService $carts) {}

    /**
     * @param  array{table: DiningTable, guest: TableGuest, conversation: AssistantConversation, turn: string}  $scope
     * @param  array<string, mixed>  $args
     * @return array{0: int, 1: array<string, mixed>}
     */
    public function run(string $name, array $args, array $scope): array
    {
        return match ($name) {
            'search_menu' => $this->searchMenu($args),
            'get_dish_details' => $this->dishDetails($args),
            'get_restaurant_allergens' => $this->allergens($args),
            'show_items' => $this->showItems($args, $scope),
            'add_to_cart' => $this->addToCart($args, $scope),
            default => [404, ['error' => 'not_found']],
        };
    }

    /** Item ids and cart changes made during one turn, so the reply can carry cards and a refresh flag. */
    public static function turnEvents(string $turn): array
    {
        return Cache::pull('ai:turn:'.$turn, ['shown' => [], 'cart_changed' => false]);
    }

    /** @return list<array<string, mixed>> every dish of this restaurant, with its category */
    private function dishes(): array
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
            'tags' => $d['tags'], 'has_options' => $d['options'] !== [],
        ];
    }

    private function searchMenu(array $a): array
    {
        $q = mb_strtolower(trim((string) ($a['query'] ?? '')));
        $max = isset($a['max_price_minor']) ? (int) $a['max_price_minor'] : null;
        $tags = array_map('mb_strtolower', array_slice((array) ($a['tags'] ?? []), 0, 5));
        $hits = [];
        foreach ($this->dishes() as $d) {
            if (! $d['available'] || ($max !== null && $d['price'] > $max)) {
                continue;
            }
            if ($tags !== [] && array_diff($tags, array_map('mb_strtolower', $d['tags'])) !== []) {
                continue;
            }
            $name = mb_strtolower($d['name'].' '.($d['name_bn'] ?? ''));
            $rest = mb_strtolower($d['category'].' '.$d['description'].' '.implode(' ', $d['tags']));
            $score = $q === '' ? 1 : (str_contains($name, $q) ? 3 : (str_contains($rest, $q) ? 1 : 0));
            if ($score > 0) {
                $hits[] = [$score, $d];
            }
        }
        usort($hits, fn ($x, $y) => $y[0] <=> $x[0]);

        return [200, ['data' => array_map(fn ($h) => $this->brief($h[1]), array_slice($hits, 0, 8))]];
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
            'description' => $d['description'] !== '' ? $d['description'] : null,
            'calories' => $d['calories'],
            'prep_minutes' => $d['prep_minutes'],
            'allergens' => $d['allergens'],
            'allergens_recorded' => $d['allergens'] !== [],
            'options' => array_map(fn ($o) => [
                'id' => $o['id'], 'label' => $o['label'], 'min' => $o['min'], 'max' => $o['max'], 'price_mode' => $o['price_mode'],
                'choices' => array_map(fn ($c) => ['id' => $c['id'], 'label' => $c['label'], 'price_minor' => $c['price_minor']], $o['choices']),
            ], $d['options']),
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

        return [200, ['data' => ['restaurant_allergen_list' => array_values($names)]]];
    }

    private function showItems(array $a, array $scope): array
    {
        $ids = [];
        foreach (array_slice((array) ($a['item_ids'] ?? []), 0, 4) as $id) {
            $d = $this->find((string) $id);
            if ($d !== null && $d['available']) {
                $ids[] = $d['id'];
            }
        }
        if ($ids === []) {
            return [404, ['error' => 'not_found']];
        }
        $this->record($scope['turn'], fn (array $e) => ['shown' => array_values(array_unique([...$e['shown'], ...$ids]))] + $e);

        return [200, ['data' => ['shown' => $ids]]];
    }

    private function addToCart(array $a, array $scope): array
    {
        // The model must have the guest's direct request or a yes to its suggestion.
        if (($a['guest_confirmed'] ?? false) !== true) {
            return [403, ['error' => 'not_allowed']];
        }
        $d = $this->find((string) ($a['item_id'] ?? ''));
        if ($d === null || ! $d['available']) {
            return [404, ['error' => 'not_found']];
        }
        $data = ['item_id' => $d['id'], 'qty' => (int) ($a['qty'] ?? 1), 'choices' => (array) ($a['choices'] ?? []), 'note' => null];
        if ($data['qty'] < 1 || $data['qty'] > 20) {
            return [422, ['error' => 'invalid']];
        }

        try {
            $line = $this->carts->add($scope['table']->id, $scope['guest'], $data);
        } catch (ValidationException $e) {
            return [422, ['error' => 'invalid', 'reason' => collect($e->errors())->flatten()->first()]];
        }
        $this->record($scope['turn'], fn (array $e) => ['cart_changed' => true] + $e);

        return [200, ['data' => [
            'added' => ['name' => $d['name'], 'qty' => $line->qty],
            'your_lines' => CartLine::query()->where('dining_table_id', $scope['table']->id)->where('guest_id', $scope['guest']->id)->count(),
        ]]];
    }

    private function record(string $turn, callable $merge): void
    {
        $events = Cache::get('ai:turn:'.$turn, ['shown' => [], 'cart_changed' => false]);
        Cache::put('ai:turn:'.$turn, $merge($events), 300);
    }
}
