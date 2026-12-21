<?php

namespace App\Modules\Assistant\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class AssistantConversation extends Model
{
    use BelongsToTenant;

    protected $table = 'assistant_conversations';

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['locale' => 'string', 'last_active_at' => 'datetime', 'memory' => 'array', 'pending' => 'array', 'test_cart' => 'array'];

    protected static function booted(): void
    {
        static::creating(fn (self $m) => $m->public_id ??= (string) Str::ulid());
    }

    public function isPlayground(): bool
    {
        return $this->kind === 'playground';
    }
}
