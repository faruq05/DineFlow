<?php

namespace App\Modules\Menu\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class MenuItem extends Model
{
    use BelongsToTenant;

    protected $fillable = [
        'menu_category_id', 'name_en', 'name_bn', 'description_en', 'description_bn',
        'price_minor', 'is_available', 'sort_order', 'tags', 'options', 'emoji', 'calories', 'prep_minutes', 'allergens',
        'ingredients', 'spice_level', 'dietary', 'selling_point', 'is_recommended', 'popularity', 'allergens_checked', 'combo_items',
    ];

    protected $casts = [
        'is_available' => 'boolean', 'price_minor' => 'integer', 'tags' => 'array', 'options' => 'array', 'allergens' => 'array',
        'calories' => 'integer', 'prep_minutes' => 'integer', 'ingredients' => 'array', 'dietary' => 'array',
        'is_recommended' => 'boolean', 'allergens_checked' => 'boolean', 'combo_items' => 'array',
    ];

    protected static function booted(): void
    {
        static::creating(fn (MenuItem $i) => $i->public_id ??= (string) Str::ulid());
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(MenuCategory::class, 'menu_category_id');
    }
}
