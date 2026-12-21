<?php

namespace App\Modules\PlatformFinance\Payments;

use RuntimeException;

/** Online payment cannot be offered right now. The message is safe to show. */
class PaymentUnavailable extends RuntimeException {}
