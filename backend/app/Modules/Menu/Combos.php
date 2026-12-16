<?php

namespace App\Modules\Menu;

use App\Modules\Menu\Models\MenuItem;
use Illuminate\Support\Collection;

/**
 * A combo is a dish the restaurant prices itself and builds from other dishes. It is ordered like any
 * dish; it can be sold only while every dish in it can be.
 */
final class Combos
{
    /**
     * @param  Collection<int, MenuItem>  $all  dishes by id, with their category
     * @return array{items: list<array{name: string, name_bn: ?string, qty: int}>, available: bool, members: list<MenuItem>}
     */
    public static function of(MenuItem $combo, Collection $all): array
    {
        $items = [];
        $members = [];
        $available = true;
        foreach ($combo->combo_items ?? [] as $part) {
            $dish = $all->get($part['item_id']);
            if ($dish === null || ! $dish->is_available || ! $dish->category?->getAttribute('is_active')) {
                $available = false;
            }
            if ($dish !== null) {
                $items[] = ['name' => $dish->name_en, 'name_bn' => $dish->name_bn, 'qty' => (int) $part['qty']];
                $members[] = $dish;
            }
        }

        return ['items' => $items, 'available' => $available, 'members' => $members];
    }

    /** Nothing is recorded and nobody has checked: for a combo, that is so if it is for any dish in it. */
    public static function allergensMissing(MenuItem $item, Collection $all): bool
    {
        if ($item->allergens_checked) {
            return false;
        }
        $members = self::of($item, $all)['members'];
        if ($members === []) {
            return ($item->allergens ?? []) === [];
        }

        return collect($members)->contains(fn (MenuItem $m) => ! $m->allergens_checked && ($m->allergens ?? []) === []);
    }
}
