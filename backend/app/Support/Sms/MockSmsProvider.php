<?php

namespace App\Support\Sms;

use Illuminate\Support\Facades\Log;

/** MOCK: writes to the log, sends nothing. ProviderGuard refuses it in production. */
class MockSmsProvider implements SmsProvider
{
    public function send(string $phone, string $message): void
    {
        Log::info('[MOCK SMS] '.$message, ['phone' => $phone]);
    }

    public function isMock(): bool
    {
        return true;
    }
}
