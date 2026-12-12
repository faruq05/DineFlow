<?php

namespace App\Modules\Menu\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MenuItem extends Model
{
    use BelongsToTenant;

    protected $fillable = [
        'menu_category_id', 'name_en', 'name_bn', 'description_en',
        'price_minor', 'is_available', 'sort_order',
    ];

    protected $casts = ['is_available' => 'boolean', 'price_minor' => 'integer'];

    public function category(): BelongsTo
    {
        return $this->belongsTo(MenuCategory::class, 'menu_category_id');
    }
}
