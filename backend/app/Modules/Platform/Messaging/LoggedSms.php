<?php

namespace App\Modules\Platform\Messaging;

use App\Support\Sms\SmsFailed;
use App\Support\Sms\SmsProvider;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** The guest one-time code through the real gateway, with a delivery record that never holds the code. */
class LoggedSms implements SmsProvider
{
    public function __construct(private readonly SmsProvider $gateway) {}

    public function send(string $phone, string $message): void
    {
        $error = null;
        try {
            $this->gateway->send($phone, $message);
        } catch (SmsFailed $e) {
            $error = $e->getMessage();
        }
        $context = app(TenantContext::class);
        DB::table('platform_messages')->insert([
            'channel' => 'sms', 'provider' => 'gateway', 'is_test' => false, 'tenant_id' => $context->id(),
            'recipient' => $phone, 'subject' => null, 'body' => 'One-time code', 'status' => $error === null ? 'sent' : 'failed',
            'error' => $error, 'created_by' => null, 'created_at' => now(),
        ]);
        if ($error !== null) {
            throw ValidationException::withMessages(['phone' => ['The code could not be sent. Please ask a member of staff.']]);
        }
    }

    public function isMock(): bool
    {
        return false;
    }
}
