<?php

namespace App\Modules\Assistant\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class AssistantAccessLog extends Model
{
    use BelongsToTenant;

    protected $table = 'assistant_access_logs';

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['created_at' => 'datetime'];

    public const UPDATED_AT = null;
}
