<?php

namespace App\Modules\Operations\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class ServiceRequest extends Model
{
    use BelongsToTenant;

    protected $guarded = ['id', 'tenant_id'];
}
