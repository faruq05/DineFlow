<?php

namespace App\Modules\Tenancy\Models;

use App\Models\User;
use Database\Factories\TenantFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Tenant extends Model
{
    /** @use HasFactory<TenantFactory> */
    use HasFactory;

    protected $fillable = ['name', 'slug', 'currency', 'timezone', 'locale', 'settings'];

    protected $casts = ['settings' => 'array'];

    protected static function booted(): void
    {
        static::creating(fn (Tenant $t) => $t->public_id ??= (string) Str::ulid());
    }

    protected static function newFactory(): TenantFactory
    {
        return TenantFactory::new();
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }
}
