<?php

namespace App\Modules\Marketing\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * @property string $name
 * @property string $phone
 * @property ?string $email
 * @property string $unsubscribe_token
 * @property ?Carbon $consent_at
 * @property ?Carbon $last_visit_at
 * @property ?Carbon $followed_up_at
 */
class GuestContact extends Model
{
    use BelongsToTenant;

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['consent_at' => 'datetime', 'last_visit_at' => 'datetime', 'followed_up_at' => 'datetime'];

    protected static function booted(): void
    {
        static::creating(fn (GuestContact $c) => $c->unsubscribe_token ??= Str::random(64));
    }
}
