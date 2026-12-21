<?php

namespace App\Modules\Menu\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MenuOffer extends Model
{
    use BelongsToTenant;

    protected $fillable = ['menu_item_id', 'label', 'percent_off', 'is_special', 'starts_at', 'ends_at'];

    protected $casts = ['percent_off' => 'integer', 'is_special' => 'boolean', 'starts_at' => 'datetime', 'ends_at' => 'datetime'];

    /** @return BelongsTo<MenuItem, $this> */
    public function item(): BelongsTo
    {
        return $this->belongsTo(MenuItem::class, 'menu_item_id');
    }
}
