<?php

namespace App\Support\Sms;

use RuntimeException;

/** The message did not leave. The text is safe to show: it never carries the gateway address or a key. */
class SmsFailed extends RuntimeException {}
