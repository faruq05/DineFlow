<?php

namespace App\Modules\Support\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $public_id
 * @property string $number
 * @property int $tenant_id
 * @property string $type
 * @property ?int $plan_id
 * @property ?string $plan_name
 * @property ?string $interval
 * @property ?string $details
 * @property string $status
 * @property ?int $invoice_id
 * @property ?int $approved_price_minor
 * @property ?string $decision_note
 * @property mixed $decided_at
 * @property mixed $processed_at
 * @property mixed $created_at
 */
class SubscriptionRequest extends Model
{
    use BelongsToTenant;

    public const TYPES = ['renewal', 'upgrade', 'downgrade', 'custom'];

    /** Statuses in which the request is still being worked on. */
    public const OPEN = ['pending', 'clarification', 'awaiting_payment', 'payment_confirmed'];

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['decided_at' => 'datetime', 'processed_at' => 'datetime'];
}
