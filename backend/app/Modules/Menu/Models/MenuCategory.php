<?php

namespace App\Modules\Menu\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class MenuCategory extends Model
{
    use BelongsToTenant;

    protected $fillable = ['name_en', 'name_bn', 'sort_order', 'is_active'];

    protected $casts = ['is_active' => 'boolean'];

    /** @return HasMany<MenuItem, $this> */
    public function items(): HasMany
    {
        return $this->hasMany(MenuItem::class);
    }
}
