<?php

namespace App\Modules\Ordering\Models;

use App\Modules\Ordering\OrderStatus;
use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Order extends Model
{
    use BelongsToTenant;

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['status' => OrderStatus::class, 'charges' => 'array'];

    protected static function booted(): void
    {
        static::creating(fn (Order $o) => $o->public_id ??= (string) Str::ulid());
    }

    public function statusLogs(): HasMany
    {
        return $this->hasMany(OrderStatusLog::class)->orderBy('id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class)->orderBy('id');
    }
}
