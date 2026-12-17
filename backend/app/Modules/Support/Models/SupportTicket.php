<?php

namespace App\Modules\Support\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $public_id
 * @property string $number
 * @property int $tenant_id
 * @property string $category
 * @property string $subject
 * @property string $status
 * @property string $priority
 * @property ?int $assigned_to
 * @property mixed $last_activity_at
 * @property mixed $closed_at
 * @property mixed $created_at
 */
class SupportTicket extends Model
{
    use BelongsToTenant;

    public const CATEGORIES = ['technical', 'billing', 'account', 'feature', 'other'];

    public const STATUSES = ['open', 'in_progress', 'waiting_restaurant', 'resolved', 'closed'];

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['last_activity_at' => 'datetime', 'closed_at' => 'datetime'];

    /** @return HasMany<SupportMessage, $this> */
    public function messages(): HasMany
    {
        return $this->hasMany(SupportMessage::class, 'ticket_id');
    }
}
