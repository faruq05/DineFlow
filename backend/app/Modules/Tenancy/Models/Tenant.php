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

    /** Web names that would read as part of DineFlow itself. */
    public const RESERVED_SLUGS = ['admin', 'api', 'dashboard', 'dineflow', 'login', 'logout', 'me', 'platform', 'reset-password', 'signup', 'support', 'www'];

    /** On until the owner switches it off. */
    public function hasPublicPage(): bool
    {
        return (bool) ($this->settings['public_page'] ?? true);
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

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }
}
