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
