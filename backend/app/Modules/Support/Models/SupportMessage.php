<?php

namespace App\Modules\Support\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property int $ticket_id
 * @property string $author_side
 * @property string $author_name
 * @property string $body
 * @property bool $internal
 * @property mixed $created_at
 */
class SupportMessage extends Model
{
    use BelongsToTenant;

    public const UPDATED_AT = null;

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['internal' => 'boolean', 'created_at' => 'datetime'];

    /** @return HasMany<SupportAttachment, $this> */
    public function attachments(): HasMany
    {
        return $this->hasMany(SupportAttachment::class, 'message_id');
    }
}
