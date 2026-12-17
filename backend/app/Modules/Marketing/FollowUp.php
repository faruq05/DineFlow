<?php

namespace App\Modules\Marketing;

use App\Modules\Marketing\Models\Coupon;
use App\Modules\Marketing\Models\GuestContact;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Mail\EmailProvider;
use App\Support\Tenancy\TenantContext;
use Throwable;

/** Emails a coupon to guests who said yes, a set number of days after their last visit. */
class FollowUp
{
    public const DEFAULTS = ['enabled' => false, 'after_days' => 7, 'percent' => 10, 'valid_days' => 30];

    public function __construct(private EmailProvider $mail, private TenantContext $context) {}

    /** @return array{enabled: bool, after_days: int, percent: int, valid_days: int} */
    public static function settings(Tenant $tenant): array
    {
        return array_merge(self::DEFAULTS, $tenant->settings['follow_up'] ?? []);
    }

    /** @return int how many messages went out */
    public function run(Tenant $tenant): int
    {
        $settings = self::settings($tenant);
        if (! $settings['enabled'] || $tenant->status !== 'active') {
            return 0;
        }

        return $this->context->runAs($tenant, function () use ($tenant, $settings) {
            $due = GuestContact::query()->whereNotNull('consent_at')->whereNotNull('email')
                ->where('last_visit_at', '<=', now()->subDays($settings['after_days']))
                ->where(fn ($q) => $q->whereNull('followed_up_at')->orWhereColumn('followed_up_at', '<', 'last_visit_at'))
                ->limit(500)->get();

            return $due->filter(fn (GuestContact $c) => $this->send($tenant, $c, $settings))->count();
        });
    }

    /** @param array{after_days: int, percent: int, valid_days: int, enabled: bool} $settings */
    private function send(Tenant $tenant, GuestContact $contact, array $settings): bool
    {
        $before = $contact->followed_up_at;
        // Claim the guest first, so two runs at once cannot both write to them.
        $claimed = GuestContact::query()->whereKey($contact->id)
            ->where(fn ($q) => $q->whereNull('followed_up_at')->orWhereColumn('followed_up_at', '<', 'last_visit_at'))
            ->update(['followed_up_at' => now()]);
        if ($claimed !== 1) {
            return false;
        }

        $coupon = Coupon::create([
            'code' => Coupon::newCode(), 'kind' => 'percent', 'value' => $settings['percent'] * 100,
            'expires_at' => now()->addDays($settings['valid_days']), 'source' => 'follow_up',
        ]);
        $until = $coupon->expires_at->setTimezone($tenant->timezone)->toFormattedDateString();
        $stop = rtrim((string) config('app.url'), '/').'/api/v1/unsubscribe/'.$contact->unsubscribe_token;

        try {
            $this->mail->send((string) $contact->email, "A {$settings['percent']}% thank-you from {$tenant->name}",
                "Hi {$contact->name},\n\nThank you for visiting {$tenant->name}. Here is {$settings['percent']}% off your next order.\n\n"
                ."Coupon code: {$coupon->code}\nValid until {$until}, for one order.\n\nEnter the code when you confirm your order.\n\n"
                ."Stop these emails: {$stop}\n");
        } catch (Throwable $e) {
            report($e);
            $coupon->delete();
            GuestContact::query()->whereKey($contact->id)->update(['followed_up_at' => $before]);

            return false;
        }

        return true;
    }
}
