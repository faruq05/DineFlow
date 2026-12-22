<?php

namespace App\Modules\Auth\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

/**
 * A tablet or phone the owner has enrolled. Only an enrolled device can sign staff in with a PIN.
 *
 * @property int $id
 * @property int $tenant_id
 * @property string $name
 */
class StaffDevice extends Model
{
    use BelongsToTenant;

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['code_expires_at' => 'datetime', 'enrolled_at' => 'datetime', 'last_used_at' => 'datetime', 'revoked_at' => 'datetime'];

    protected $hidden = ['code_hash', 'token_hash'];
}
