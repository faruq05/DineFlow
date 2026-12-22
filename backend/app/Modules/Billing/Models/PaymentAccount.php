<?php

namespace App\Modules\Billing\Models;

use App\Modules\Platform\Vault;
use App\Support\SslCommerz\Client;
use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;

/**
 * The restaurant's own payment account. The store password is encrypted and never leaves the server.
 *
 * @property string $store_id
 * @property string $store_password
 * @property bool $is_sandbox
 * @property bool $is_active
 */
class PaymentAccount extends Model
{
    use BelongsToTenant;

    protected $guarded = ['id', 'tenant_id'];

    protected $hidden = ['store_password'];

    protected $casts = ['is_sandbox' => 'boolean', 'is_active' => 'boolean'];

    public static function current(): ?self
    {
        return self::query()->first();
    }

    public function client(): Client
    {
        return new Client($this->store_id, Vault::open($this->store_password), $this->is_sandbox);
    }
}
