<?php

namespace App\Modules\Tenancy\Http;

use App\Http\Controllers\Controller;
use App\Modules\Menu\PublicMenu;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;

/** A restaurant's public page, found by its web name. Read only: ordering still needs a table QR. */
class PublicRestaurantController extends Controller
{
    public function show(string $slug, TenantContext $context, PublicMenu $menu): JsonResponse
    {
        $restaurant = Tenant::query()->where('slug', $slug)->first();
        abort_unless($restaurant !== null && $restaurant->hasPublicPage(), 404, 'Restaurant not found.');
        $context->set($restaurant);

        return response()->json([
            'restaurant' => [
                'name' => $restaurant->name,
                'currency' => $restaurant->currency,
                'locale' => $restaurant->locale,
                'theme' => $restaurant->theme(),
                ...$restaurant->profile(),
            ],
            'categories' => $menu->categories($restaurant),
        ]);
    }
}
