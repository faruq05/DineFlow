<?php

namespace App\Modules\Ordering;

use App\Modules\Menu\DishOptions;
use App\Modules\Menu\Models\MenuItem;
use Illuminate\Validation\ValidationException;

/**
 * Turns client cart lines (item id, qty, choice ids, note) into priced lines.
 * Every price comes from the database; client prices are never read.
 * Item lookups are tenant-scoped, so another restaurant's item id does not exist here.
 */
class CartPricer
{
    /**
     * @param  list<array{item_id: string, qty: int, choices?: array<string, list<string>>, note?: ?string}>  $lines
     * @return list<array{item: MenuItem, qty: int, unit: int, choices: list<array<string, mixed>>, note: ?string}>
     */
    public function price(array $lines): array
    {
        $items = MenuItem::with('category')
            ->whereIn('public_id', array_column($lines, 'item_id'))
            ->get()->keyBy('public_id');

        return array_map(function (array $line, int $i) use ($items) {
            $item = $items->get($line['item_id']);
            if ($item === null || ! $item->is_available || ! $item->category?->is_active) {
                $this->fail("lines.$i.item_id", 'This dish is not available right now.');
            }

            $picked = $line['choices'] ?? [];
            $unit = $item->price_minor;
            $snapshot = [];
            foreach (DishOptions::available($item->options) as $option) {
                $ids = array_values(array_unique($picked[$option['id']] ?? []));
                unset($picked[$option['id']]);
                if (count($ids) < $option['min'] || ($option['max'] !== null && count($ids) > $option['max'])) {
                    $this->fail("lines.$i.choices", $this->howMany($option));
                }
                $byId = array_column($option['choices'], null, 'id');
                foreach ($ids as $id) {
                    $choice = $byId[$id] ?? null;
                    if ($choice === null) {
                        $this->fail("lines.$i.choices", 'That choice is not available.');
                    }
                    // A size replaces the dish price; everything else is added on top.
                    $unit = $option['price_mode'] === 'base' ? $unit - $item->price_minor + $choice['price_minor'] : $unit + $choice['price_minor'];
                    $snapshot[] = ['option' => $option['label'], 'label' => $choice['label'], 'price_minor' => $choice['price_minor']];
                }
            }
            if ($picked !== []) {
                $this->fail("lines.$i.choices", 'Unknown option.');
            }

            return ['item' => $item, 'qty' => $line['qty'], 'unit' => $unit, 'choices' => $snapshot, 'note' => $line['note'] ?? null];
        }, $lines, array_keys($lines));
    }

    /** @return array<string, mixed> validation rules for a cart payload */
    public static function rules(): array
    {
        return [
            'lines' => ['required', 'array', 'min:1', 'max:30'],
            'lines.*.item_id' => ['required', 'string', 'max:30'],
            'lines.*.qty' => ['required', 'integer', 'min:1', 'max:20'],
            'lines.*.choices' => ['sometimes', 'array'],
            'lines.*.choices.*' => ['array'],
            'lines.*.choices.*.*' => ['string', 'max:40'],
            'lines.*.note' => ['nullable', 'string', 'max:200'],
        ];
    }

    /** @param array{label: string, min: int, max: int|null} $option */
    private function howMany(array $option): string
    {
        ['label' => $label, 'min' => $min, 'max' => $max] = $option;

        return match (true) {
            $min === 1 && $max === 1 => "Please choose one: $label.",
            $max === null => "Please choose at least $min: $label.",
            $min === 0 => "Please choose at most $max: $label.",
            default => "Please choose $min to $max: $label.",
        };
    }

    private function fail(string $key, string $message): never
    {
        throw ValidationException::withMessages([$key => [$message]]);
    }
}
