<?php

namespace App\Modules\Menu;

use App\Modules\Menu\Models\MenuOffer;

/**
 * Offers running right now. The one place a discount is worked out, so the menu, the cart, the order
 * and the bill always agree. Offers on one dish do not add up: the largest counts.
 */
final class Offers
{
    /** @return array<int, array{percent: int, label: ?string, special: bool, ends_at: string}> by menu item id */
    public static function running(): array
    {
        $out = [];
        $rows = MenuOffer::query()->where('starts_at', '<=', now())->where('ends_at', '>', now())->orderByDesc('percent_off')->orderBy('id')->get();
        foreach ($rows as $o) {
            $out[$o->menu_item_id] ??= ['percent' => $o->percent_off, 'label' => $o->label, 'special' => false, 'ends_at' => $o->ends_at->toIso8601String()];
            $out[$o->menu_item_id]['special'] = $out[$o->menu_item_id]['special'] || $o->is_special;
        }

        return $out;
    }

    /** Money is whole poisha; the discount rounds half up. */
    public static function reduce(int $priceMinor, int $percent): int
    {
        return $priceMinor - intdiv($priceMinor * $percent + 50, 100);
    }
}
