<?php

namespace App\Modules\Customers;

use App\Modules\Customers\Models\OtpChallenge;
use App\Modules\Platform\PlatformSettings;
use App\Support\Sms\SmsProvider;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** Guest phone check: 6-digit code (5 min, 5 tries, 60s resend), then a 30-minute verification token. */
class OtpService
{
    public const RESEND_SECONDS = 60;

    public function __construct(private SmsProvider $sms) {}

    /** Returns the code only when the SMS driver is the mock. */
    public function send(string $phone): ?string
    {
        $last = OtpChallenge::query()->where('phone', $phone)->latest('id')->first();
        if ($last && $last->created_at->gt(now()->subSeconds(self::RESEND_SECONDS))) {
            throw ValidationException::withMessages(['phone' => ['Please wait a minute before asking for another code.']]);
        }

        $today = fn () => OtpChallenge::query()->where('created_at', '>', now()->subDay());
        // The phone cap counts every restaurant; only the number of codes is read across them.
        if ($today()->withoutGlobalScope('tenant')->where('phone', $phone)->count() >= $this->limit('per_phone_per_day')) {
            throw ValidationException::withMessages(['phone' => ['Too many codes for this number today. Please ask a member of staff.']]);
        }
        if ($today()->count() >= $this->limit('per_restaurant_per_day')) {
            throw ValidationException::withMessages(['phone' => ['Codes are not available right now. Please ask a member of staff.']]);
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        OtpChallenge::create([
            'phone' => $phone,
            'code_hash' => $this->hash($code),
            'expires_at' => now()->addMinutes(5),
        ]);
        $this->sms->send($phone, "Your DineFlow code is $code");

        return $this->sms->isMock() ? $code : null;
    }

    private function limit(string $name): int
    {
        return (int) (PlatformSettings::get('sms_'.$name) ?: config('dineflow.sms_limits.'.$name));
    }

    public function verify(string $phone, string $code): string
    {
        $c = OtpChallenge::query()->where('phone', $phone)->whereNull('verified_at')->latest('id')->first();
        if (! $c || $c->expires_at->isPast() || $c->attempts >= 5) {
            throw ValidationException::withMessages(['code' => ['This code expired. Ask for a new one.']]);
        }
        $c->increment('attempts');
        if (! hash_equals($c->code_hash, $this->hash($code))) {
            throw ValidationException::withMessages(['code' => ['Wrong code.']]);
        }
        $token = Str::random(48);
        $c->update(['verified_at' => now(), 'token_hash' => hash('sha256', $token)]);

        return $token;
    }

    public function isVerified(string $phone, string $token): bool
    {
        return OtpChallenge::query()
            ->where('phone', $phone)
            ->where('token_hash', hash('sha256', $token))
            ->where('verified_at', '>', now()->subMinutes(30))
            ->exists();
    }

    private function hash(string $code): string
    {
        return hash_hmac('sha256', $code, (string) config('app.key'));
    }
}
