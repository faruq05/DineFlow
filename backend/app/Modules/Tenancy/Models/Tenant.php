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

    public const PROFILE = ['branch', 'address', 'hours', 'tagline'];

    protected $casts = ['settings' => 'array'];

    protected static function booted(): void
    {
        static::creating(fn (Tenant $t) => $t->public_id ??= (string) Str::ulid());
    }

    protected static function newFactory(): TenantFactory
    {
        return TenantFactory::new();
    }

    // Restaurant settings are data (rule 19): no hardcoded tax or service charge.
    public function serviceChargeBps(): int
    {
        return (int) ($this->settings['service_charge_bps'] ?? 0);
    }

    public function taxBps(): int
    {
        return (int) ($this->settings['tax_bps'] ?? 0);
    }

    /** Supplementary duty, charged on the food subtotal. Zero unless the owner sets it. */
    public function dutyBps(): int
    {
        return (int) ($this->settings['duty_bps'] ?? 0);
    }

    /** Text the diner sees at the table. @return array<string, ?string> */
    public function profile(): array
    {
        return array_combine(self::PROFILE, array_map(fn ($k) => $this->settings[$k] ?? null, self::PROFILE));
    }

    /** @return array<string, mixed>|null Theme JSON used by the customer app. */
    public function theme(): ?array
    {
        return $this->settings['theme'] ?? null;
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }
}
