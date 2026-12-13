<?php

namespace App\Modules\Menu;

use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Storage\FileStorageProvider;

/** The menu as anyone may see it: shown categories, switched-on options. Needs the tenant in context. */
final class PublicMenu
{
    public function __construct(private FileStorageProvider $storage) {}

    /** @return list<array<string, mixed>> */
    public function categories(Tenant $restaurant): array
    {
        $categories = MenuCategory::query()->where('is_active', true)->orderBy('sort_order')->orderBy('id')
            ->with(['items' => fn ($q) => $q->orderBy('sort_order')->orderBy('id')])->get();

        return $categories->map(fn (MenuCategory $c) => [
            'name' => $c->name_en,
            'name_bn' => $c->name_bn,
            'items' => $c->items->map(fn ($i) => [
                'id' => $i->public_id,
                'name' => $i->name_en,
                'name_bn' => $i->name_bn,
                'description' => $i->description_en ?? '',
                'price' => $i->price_minor,
                'available' => $i->is_available,
                'emoji' => $i->emoji,
                'tags' => $i->tags ?? [],
                'options' => DishOptions::available($i->options),
                'allergens' => $restaurant->allergenNames($i->allergens),
                'calories' => $i->calories,
                'prep_minutes' => $i->prep_minutes,
                'image_url' => $i->image_path ? $this->storage->url($i->image_path) : null,
            ])->values()->all(),
        ])->values()->all();
    }
}
