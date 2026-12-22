<?php

namespace App\Modules\Platform\Models;

use Illuminate\Database\Eloquent\Model;

/** One entry of the platform's model registry. */
class AiModel extends Model
{
    protected $table = 'ai_models';

    protected $fillable = ['name', 'kind', 'model', 'base_url', 'role', 'priority', 'timeout_ms', 'enabled'];

    protected $casts = ['priority' => 'integer', 'timeout_ms' => 'integer', 'enabled' => 'boolean'];
}
