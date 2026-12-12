<?php

namespace App\Modules\Ordering\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class OrderStatusLog extends Model
{
    use BelongsToTenant;

    protected $guarded = ['id', 'tenant_id'];
}
