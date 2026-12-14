<?php

namespace App\Modules\Menu\Http;

use App\Http\Controllers\Controller;
use App\Modules\Menu\DishOptions;
use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\Menu\Requests\StoreCategoryRequest;
use App\Modules\Menu\Requests\StoreItemRequest;
use App\Modules\Menu\Requests\UpdateCategoryRequest;
use App\Modules\Menu\Requests\UpdateItemRequest;
use App\Support\Storage\FileStorageProvider;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MenuController extends Controller
{
    /** Full menu for the dashboard (all staff roles can read). */
    public function index(): JsonResponse
    {
        $categories = MenuCategory::with('items')->orderBy('sort_order')->orderBy('id')->get();

        return response()->json(['data' => $categories->map(fn ($c) => $this->categoryPayload($c))]);
    }

    public function storeCategory(StoreCategoryRequest $request): JsonResponse
    {
        $category = MenuCategory::create($request->validated());

        return response()->json(['data' => $this->categoryPayload($category)], 201);
    }

    public function updateCategory(UpdateCategoryRequest $request, int $category): JsonResponse
    {
        $category = MenuCategory::query()->findOrFail($category); // tenant-scoped; runs after tenant middleware
        $category->update($request->validated());

        return response()->json(['data' => $this->categoryPayload($category)]);
    }

    public function destroyCategory(int $category): JsonResponse
    {
        $category = MenuCategory::query()->findOrFail($category);
        $category->delete();

        return response()->json(null, 204);
    }

    public function storeItem(StoreItemRequest $request, FileStorageProvider $storage): JsonResponse
    {
        $item = new MenuItem($this->itemData($request));
        $item->image_path = $this->maybeStoreImage($request, $storage);
        $item->save();

        return response()->json(['data' => $this->itemPayload($item)], 201);
    }

    public function updateItem(UpdateItemRequest $request, int $item, FileStorageProvider $storage): JsonResponse
    {
        $item = MenuItem::query()->findOrFail($item);
        $item->fill($this->itemData($request));
        if ($path = $this->maybeStoreImage($request, $storage)) {
            if ($item->image_path) {
                $storage->delete($item->image_path);
            }
            $item->image_path = $path;
        }
        $item->save();

        return response()->json(['data' => $this->itemPayload($item)]);
    }

    public function destroyItem(int $item, FileStorageProvider $storage): JsonResponse
    {
        $item = MenuItem::query()->findOrFail($item);
        if ($item->image_path) {
            $storage->delete($item->image_path);
        }
        $item->delete();

        return response()->json(null, 204);
    }

    /** @return array<string, mixed> */
    private function itemData(StoreItemRequest $request): array
    {
        $data = $request->safe()->except('image');
        if (array_key_exists('options', $data)) {
            $data['options'] = DishOptions::normalise($data['options']);
        }

        return $data;
    }

    private function maybeStoreImage(Request $request, FileStorageProvider $storage): ?string
    {
        if (! $request->hasFile('image')) {
            return null;
        }
        // Tenant-scoped folder; the tenant id comes from context, not the request.
        $tenant = app(TenantContext::class)->get();

        return $storage->put('menu/'.$tenant->public_id, $request->file('image'));
    }

    /** @return array<string, mixed> */
    private function categoryPayload(MenuCategory $c): array
    {
        return [
            'id' => $c->id,
            'name_en' => $c->name_en,
            'name_bn' => $c->name_bn,
            'sort_order' => $c->sort_order,
            'is_active' => $c->is_active,
            'items' => $c->relationLoaded('items') ? $c->items->map(fn ($i) => $this->itemPayload($i))->values() : [],
        ];
    }

    /** @return array<string, mixed> */
    private function itemPayload(MenuItem $i): array
    {
        return [
            'id' => $i->id,
            'public_id' => $i->public_id,
            'calories' => $i->calories,
            'prep_minutes' => $i->prep_minutes,
            'menu_category_id' => $i->menu_category_id,
            'name_en' => $i->name_en,
            'name_bn' => $i->name_bn,
            'description_en' => $i->description_en,
            'price_minor' => $i->price_minor,
            'emoji' => $i->emoji,
            'tags' => $i->tags ?? [],
            'options' => DishOptions::normalise($i->options),
            'allergens' => $i->allergens ?? [],
            'ingredients' => $i->ingredients ?? [],
            'spice_level' => $i->spice_level,
            'dietary' => $i->dietary ?? [],
            'selling_point' => $i->selling_point,
            'is_recommended' => (bool) $i->is_recommended,
            'popularity' => $i->popularity,
            'allergens_checked' => (bool) $i->allergens_checked,
            'allergen_names' => app(TenantContext::class)->get()->allergenNames($i->allergens),
            'is_available' => $i->is_available,
            'sort_order' => $i->sort_order,
            'image_url' => $i->image_path ? app(FileStorageProvider::class)->url($i->image_path) : null,
        ];
    }
}
