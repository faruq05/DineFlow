<?php

use App\Modules\Platform\Models\PlatformAuditLog;
use App\Modules\Tenancy\Models\Tenant;

it('lets guests order without a code while DineFlow has it switched off', function () {
    $s = dinerSetup();
    Tenant::where('slug', 'urban-plate')->update(['otp_enabled' => false]);
    $cart = guestWithCart($s);
    $body = orderBody($cart, 'unused');
    unset($body['verification_token']);

    $this->getJson("/api/v1/t/{$s['token']}")->assertOk()->assertJsonPath('otp_required', false);
    $this->postJson("/api/v1/t/{$s['token']}/otp", ['phone' => '01711111111'])->assertNotFound();
    $this->postJson("/api/v1/t/{$s['token']}/orders", $body, $cart['guest'] + ['Idempotency-Key' => 'key-nocode-01'])->assertCreated();
});

it('still needs the code where it is switched on', function () {
    $s = dinerSetup();
    Tenant::where('slug', 'urban-plate')->update(['otp_enabled' => true]);
    $cart = guestWithCart($s);
    $body = orderBody($cart, 'not-a-real-token');

    $this->getJson("/api/v1/t/{$s['token']}")->assertJsonPath('otp_required', true);
    $this->postJson("/api/v1/t/{$s['token']}/orders", $body, $cart['guest'] + ['Idempotency-Key' => 'key-code-0001'])->assertForbidden();
});

it('lets a platform admin switch the code for one restaurant only', function () {
    $mine = Tenant::factory()->create(['otp_enabled' => false]);
    $other = Tenant::factory()->create(['otp_enabled' => false]);

    $this->putJson("/api/v1/platform/restaurants/{$mine->public_id}/otp", ['enabled' => true], switchAdminHeaders())->assertOk();

    expect($mine->fresh()->otp_enabled)->toBeTrue()
        ->and($other->fresh()->otp_enabled)->toBeFalse()
        ->and(PlatformAuditLog::query()->where('action', 'otp_enabled')->count())->toBe(1);
});
