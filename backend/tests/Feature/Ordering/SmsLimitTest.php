<?php

use App\Support\Sms\SmsProvider;

it('caps the codes one phone can be sent in a day', function () {
    config(['dineflow.sms_limits.per_phone_per_day' => 2]);
    $s = dinerSetup();
    $send = fn () => $this->postJson("/api/v1/t/{$s['token']}/otp", ['phone' => '01712345678']);

    $send()->assertCreated();
    $this->travel(2)->minutes();
    $send()->assertCreated();
    $this->travel(2)->minutes();
    $send()->assertStatus(422)->assertJsonValidationErrors('phone');
});

it('caps the codes one restaurant can send in a day', function () {
    config(['dineflow.sms_limits.per_restaurant_per_day' => 1]);
    $s = dinerSetup();

    $this->postJson("/api/v1/t/{$s['token']}/otp", ['phone' => '01712345678'])->assertCreated();
    $this->postJson("/api/v1/t/{$s['token']}/otp", ['phone' => '01812345678'])->assertStatus(422);
});

it('will not run an SMS driver that has no adapter', function () {
    config(['dineflow.drivers.sms' => 'real']);

    expect(fn () => app(SmsProvider::class))->toThrow(RuntimeException::class, 'No SMS adapter');
});
