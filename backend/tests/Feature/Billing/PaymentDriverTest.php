<?php

use App\Modules\Billing\DisabledPaymentGateway;
use App\Modules\Billing\PaymentGateway;
use App\Support\Config\ProviderGuard;

it('runs pay-at-restaurant only when the payment driver is none', function () {
    $s = dinerSetup();
    onlinePayments(true);
    $this->getJson("/api/v1/t/{$s['token']}")->assertJsonPath('online_payments', true);

    config(['dineflow.drivers.payment' => 'none']);
    $this->getJson("/api/v1/t/{$s['token']}")->assertJsonPath('online_payments', false)->assertJsonPath('test_payments', false);
    expect(app(PaymentGateway::class))->toBeInstanceOf(DisabledPaymentGateway::class);
});

it('accepts no online payments as a production setup', function () {
    ProviderGuard::assertNoMockInProduction('production', ['payment' => 'none', 'sms' => 'real']);
})->throwsNoExceptions();
