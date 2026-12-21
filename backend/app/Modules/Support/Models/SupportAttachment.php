<?php

namespace App\Modules\Support\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property int $message_id
 * @property string $path
 * @property string $name
 * @property string $mime
 * @property int $size
 */
class SupportAttachment extends Model
{
    use BelongsToTenant;

    public const UPDATED_AT = null;

    protected $guarded = ['id', 'tenant_id'];
}
