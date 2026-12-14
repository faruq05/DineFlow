<?php

namespace App\Modules\Ordering\Guests;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/** One phone at one table. Only the hash of its token is stored. */
class TableGuest extends Model
{
    use BelongsToTenant;

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['verified_at' => 'datetime', 'last_seen_at' => 'datetime'];

    protected static function booted(): void
    {
        static::creating(fn (self $m) => $m->public_id ??= (string) Str::ulid());
    }

    public function isVerifiedFor(string $phone): bool
    {
        return $this->verified_phone === $phone && $this->verified_at !== null;
    }
}
