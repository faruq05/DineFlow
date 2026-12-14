<?php

namespace App\Modules\Marketing;

use App\Modules\Marketing\Models\Coupon;
use Illuminate\Validation\ValidationException;

class Coupons
{
    /** An unused, unexpired coupon of this restaurant. One message for every failure, so codes can't be probed. */
    public static function find(string $code): Coupon
    {
        $coupon = Coupon::query()->where('code', strtoupper(trim($code)))->whereNull('used_at')->where('expires_at', '>', now())->first();
        if (! $coupon) {
            throw ValidationException::withMessages(['coupon' => ['That coupon is not valid or has already been used.']]);
        }

        return $coupon;
    }
}
