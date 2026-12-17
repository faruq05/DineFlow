<?php

namespace App\Modules\Assistant\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class AssistantConfigVersion extends Model
{
    use BelongsToTenant;

    protected $table = 'assistant_config_versions';

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['config' => 'array', 'published_at' => 'datetime'];

    public $timestamps = false;
}
