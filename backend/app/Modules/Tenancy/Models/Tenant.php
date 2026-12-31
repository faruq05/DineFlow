<?php

namespace App\Modules\Tenancy\Models;

use App\Models\User;
use Database\Factories\TenantFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * @property string $status active or suspended; set explicitly, never mass-assigned
 * @property ?Carbon $suspended_at
 * @property ?string $suspended_reason
 * @property bool $online_payments_enabled set by DineFlow staff only, never mass-assigned
 * @property bool $otp_enabled set by DineFlow staff only, never mass-assigned
 */
class Tenant extends Model
{
    /** @use HasFactory<TenantFactory> */
    use HasFactory;

    protected $fillable = ['name', 'slug', 'currency', 'timezone', 'locale', 'settings'];

    public const PROFILE = ['branch', 'address', 'hours', 'tagline', 'tagline_bn'];

    protected $casts = ['settings' => 'array', 'suspended_at' => 'datetime', 'online_payments_enabled' => 'boolean', 'otp_enabled' => 'boolean'];

    protected static function booted(): void
    {
        static::creating(fn (Tenant $t) => $t->public_id ??= (string) Str::ulid());
    }

    protected static function newFactory(): TenantFactory
    {
        return TenantFactory::new();
    }

    /**
     * Taxes and charges this restaurant adds to a bill. They are data (rule 19), never hardcoded.
     * Restaurants set up before charges were editable have the three fixed rates instead.
     *
     * @return list<array{name: string, rate_bps: int, on: string}>
     */
    public function charges(): array
    {
        if (isset($this->settings['charges'])) {
            return array_values($this->settings['charges']);
        }

        $old = [
            ['name' => 'Service charge', 'rate_bps' => (int) ($this->settings['service_charge_bps'] ?? 0), 'on' => 'food'],
            ['name' => 'Supplementary duty', 'rate_bps' => (int) ($this->settings['duty_bps'] ?? 0), 'on' => 'food'],
            ['name' => 'VAT', 'rate_bps' => (int) ($this->settings['tax_bps'] ?? 0), 'on' => 'running'],
        ];

        return array_values(array_filter($old, fn (array $c) => $c['rate_bps'] > 0));
    }

    private const COMMON_ALLERGENS = ['gluten' => 'Gluten', 'milk' => 'Milk', 'eggs' => 'Eggs', 'peanuts' => 'Peanuts', 'tree-nuts' => 'Tree nuts', 'fish' => 'Fish', 'shellfish' => 'Shellfish', 'soy' => 'Soy', 'sesame' => 'Sesame', 'mustard' => 'Mustard'];

    /**
     * The allergens this restaurant labels its dishes with. A common list until it saves its own.
     *
     * @return list<array{id: string, name: string, enabled: bool}>
     */
    public function allergens(): array
    {
        if (isset($this->settings['allergens'])) {
            return array_values($this->settings['allergens']);
        }

        return array_map(fn (string $id, string $name) => ['id' => $id, 'name' => $name, 'enabled' => true], array_keys(self::COMMON_ALLERGENS), self::COMMON_ALLERGENS);
    }

    /**
     * Names to show for a dish, leaving out allergens the restaurant switched off or removed.
     *
     * @param  list<string>|null  $ids
     * @return list<string>
     */
    public function allergenNames(?array $ids): array
    {
        $shown = array_filter($this->allergens(), fn (array $a) => $a['enabled'] && in_array($a['id'], $ids ?? [], true));

        return array_column($shown, 'name');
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

    /** A readable, unused slug for a new restaurant. */
    public static function makeSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'restaurant';
        $slug = $base;
        while (self::withoutGlobalScopes()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.Str::lower(Str::random(4));
        }

        return $slug;
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }
}
