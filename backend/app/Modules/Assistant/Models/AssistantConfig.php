<?php

namespace App\Modules\Assistant\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class AssistantConfig extends Model
{
    use BelongsToTenant;

    protected $table = 'assistant_configs';

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['draft' => 'array'];
}
