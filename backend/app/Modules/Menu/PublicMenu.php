<?php

namespace App\Modules\Menu;

use App\Modules\Assistant\Settings;
use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Storage\FileStorageProvider;
use Illuminate\Support\Collection;

/** The menu as anyone may see it: shown categories, switched-on options. Needs the tenant in context. */
final class PublicMenu
{
    public function __construct(private FileStorageProvider $storage) {}

    /** @return list<array<string, mixed>> */
    public function categories(Tenant $restaurant): array
    {
        $categories = MenuCategory::query()->where('is_active', true)->orderBy('sort_order')->orderBy('id')
            ->with(['items' => fn ($q) => $q->orderBy('sort_order')->orderBy('id')])->get();

        $offers = Offers::running();
        $all = MenuItem::query()->with('category')->get()->keyBy('id');
        ['config' => $config] = Settings::published();
        $selling = Popularity::fromSales((int) $config['popular_top'], (int) $config['popular_min_orders']);

        return $categories->map(fn (MenuCategory $c) => [
            'name' => $c->name_en,
            'name_bn' => $c->name_bn,
            'items' => $c->items->map(fn (MenuItem $i) => $this->item($restaurant, $i, $offers[$i->id] ?? null, $selling, $all))->values()->all(),
        ])->values()->all();
    }

    /**
     * @param  array{percent: int, label: ?string, special: bool, ends_at: string}|null  $offer
     * @param  list<int>  $selling
     * @param  Collection<int, MenuItem>  $all
     * @return array<string, mixed>
     */
    private function item(Tenant $restaurant, MenuItem $i, ?array $offer, array $selling, Collection $all): array
    {
        $combo = Combos::of($i, $all);
        // What is in the dishes of a combo is in the combo.
        $allergens = array_values(array_unique(array_merge($i->allergens ?? [], ...array_map(fn (MenuItem $m) => $m->allergens ?? [], $combo['members']))));
        $percent = $offer['percent'] ?? 0;
        $options = DishOptions::available($i->options);
        // A size is the dish price, so the offer reduces it too; add-ons are not discounted.
        foreach ($options as &$option) {
            if ($percent > 0 && $option['price_mode'] === 'base') {
                $option['choices'] = array_map(fn ($c) => ['price_minor' => Offers::reduce($c['price_minor'], $percent), 'was_minor' => $c['price_minor']] + $c, $option['choices']);
            }
        }

        return [
            'id' => $i->public_id,
            'name' => $i->name_en,
            'name_bn' => $i->name_bn,
            'description' => $i->description_en ?? '',
            'description_bn' => $i->description_bn,
            'price' => Offers::reduce($i->price_minor, $percent),
            'was' => $percent > 0 ? $i->price_minor : null,
            'offer' => $percent > 0 ? ['percent' => $percent, 'label' => $offer['label'], 'ends_at' => $offer['ends_at']] : null,
            'special' => $offer['special'] ?? false,
            'popular' => $i->popularity === 'yes' || ($i->popularity === null && in_array($i->id, $selling, true)),
            'recommended' => (bool) $i->is_recommended,
            'ingredients' => $i->ingredients ?? [],
            'spice_level' => $i->spice_level,
            'dietary' => $i->dietary ?? [],
            'selling_point' => $i->selling_point,
            'allergens_checked' => (bool) $i->allergens_checked,
            'available' => $i->is_available && $combo['available'],
            'includes' => $combo['items'],
            'allergens_missing' => Combos::allergensMissing($i, $all),
            'emoji' => $i->emoji,
            'tags' => $i->tags ?? [],
            'options' => $options,
            'allergens' => $restaurant->allergenNames($allergens),
            'calories' => $i->calories,
            'prep_minutes' => $i->prep_minutes,
            'image_url' => $i->image_path ? $this->storage->url($i->image_path) : null,
        ];
    }
}
