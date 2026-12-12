<?php

namespace App\Modules\Customers\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class OtpChallenge extends Model
{
    use BelongsToTenant;

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['expires_at' => 'datetime', 'verified_at' => 'datetime'];
}
