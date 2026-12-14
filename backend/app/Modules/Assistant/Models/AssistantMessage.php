<?php

namespace App\Modules\Assistant\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class AssistantMessage extends Model
{
    use BelongsToTenant;

    protected $table = 'assistant_messages';

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['blocks' => 'array', 'events' => 'array'];
}
