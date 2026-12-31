<?php

namespace App\Modules\Website\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $public_id
 * @property string $request_hash
 * @property string $kind
 * @property ?string $topic
 * @property string $name
 * @property string $email
 * @property ?string $phone
 * @property ?string $restaurant_name
 * @property ?string $restaurant_type
 * @property ?int $branches
 * @property ?string $preferred_time
 * @property ?string $message
 * @property string $status
 * @property ?string $note
 * @property ?int $handled_by
 * @property ?Carbon $handled_at
 * @property Carbon $created_at
 * @property-read ?User $handler
 */
class WebsiteInquiry extends Model
{
    public const KINDS = ['contact', 'demo'];

    public const TOPICS = ['general', 'onboarding', 'subscription', 'partnership', 'support'];

    public const TYPES = ['restaurant', 'cafe', 'fine-dining', 'fast-casual', 'hotel', 'other'];

    public const STATUSES = ['new', 'contacted', 'closed'];

    protected $guarded = ['id'];

    protected $casts = ['handled_at' => 'datetime', 'branches' => 'integer'];

    /** @return BelongsTo<User, $this> */
    public function handler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by');
    }

    public function reference(): string
    {
        return sprintf('W-%05d', $this->id);
    }
}
