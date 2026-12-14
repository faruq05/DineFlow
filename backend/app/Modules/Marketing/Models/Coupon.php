<?php

namespace App\Modules\Marketing\Models;

use App\Support\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property string $code
 * @property string $kind
 * @property int $value
 * @property string $source
 * @property Carbon $expires_at
 * @property ?Carbon $used_at
 * @property ?int $used_order_id
 */
class Coupon extends Model
{
    use BelongsToTenant;

    private const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    protected $guarded = ['id', 'tenant_id'];

    protected $casts = ['value' => 'integer', 'expires_at' => 'datetime', 'used_at' => 'datetime'];

    public static function newCode(): string
    {
        return implode('', array_map(fn () => self::LETTERS[random_int(0, strlen(self::LETTERS) - 1)], range(1, 8)));
    }

    /** Minor units off a food subtotal. Never more than the food itself. */
    public function discountOn(int $subtotalMinor): int
    {
        $off = $this->kind === 'percent' ? intdiv($subtotalMinor * $this->value + 5000, 10000) : $this->value;

        return min($off, $subtotalMinor);
    }
}
