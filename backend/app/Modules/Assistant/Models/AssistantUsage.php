<?php

namespace App\Modules\Assistant\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

class AssistantUsage extends Model
{
    use BelongsToTenant;

    protected $table = 'assistant_usage';

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['input_tokens' => 'integer', 'output_tokens' => 'integer', 'latency_ms' => 'integer', 'is_test' => 'boolean', 'fallback' => 'boolean', 'tokens_estimated' => 'boolean', 'created_at' => 'datetime'];

    public const UPDATED_AT = null;
}
