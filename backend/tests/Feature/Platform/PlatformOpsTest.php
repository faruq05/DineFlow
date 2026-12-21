<?php

use App\Modules\Platform\Vault;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Support\Facades\DB;

// Reuses platformHeaders / staffWith / signupOwner / restaurantId from the other platform tests.

it('stores credentials encrypted, shows only a hint, and refuses without a key or for live use here', function () {
    $h = platformHeaders();
    $body = ['provider' => 'sslcommerz', 'name' => 'store_password', 'value' => 'secret-value-1234', 'is_test' => true];

    config(['dineflow.credentials_key' => '']);
    $this->postJson('/api/v1/platform/credentials', $body, $h)->assertUnprocessable()->assertJsonValidationErrors('value');
    expect(DB::table('platform_credentials')->count())->toBe(0);

    config(['dineflow.credentials_key' => 'base64:'.base64_encode(str_repeat('k', 32))]);
    $res = $this->postJson('/api/v1/platform/credentials', $body, $h)->assertOk();
    expect(json_encode($res->json()))->not->toContain('secret-value-1234');
    $row = DB::table('platform_credentials')->first();
    expect($row->payload)->not->toContain('secret-value')->and(Vault::open($row->payload))->toBe('secret-value-1234')->and($row->hint)->toBe('1234');
    expect($res->json('data.credentials.0.hint'))->toBe('1234');

    $this->postJson('/api/v1/platform/credentials', ['is_test' => false] + $body, $h)->assertUnprocessable()->assertJsonValidationErrors('is_test');

    $this->getJson('/api/v1/platform/settings', staffWith(['usage.view']))->assertForbidden();
    $this->deleteJson('/api/v1/platform/credentials/'.$row->id, [], $h)->assertOk();
    expect(DB::table('platform_credentials')->count())->toBe(0);
});

it('validates settings and keeps the mock payment provider out of production', function () {
    $h = platformHeaders();
    $this->patchJson('/api/v1/platform/settings', ['payment_provider' => 'paypal'], $h)->assertUnprocessable();
    $res = $this->patchJson('/api/v1/platform/settings', ['payment_provider' => 'sslcommerz', 'unit_cost_sms_minor' => 50], $h)->assertOk();
    expect($res->json('data.settings.payment_provider'))->toBe('sslcommerz')->and($res->json('data.settings.unit_cost_sms_minor'))->toBe('50');
});

it('counts AI and SMS usage per restaurant, estimates cost from unit costs, and lists the rows behind each count', function () {
    $h = platformHeaders();
    $rid = restaurantId('Alpha Grill');
    $tenant = Tenant::query()->where('public_id', $rid)->firstOrFail();
    foreach ([1500, 1500] as $in) {
        DB::table('assistant_usage')->insert(['tenant_id' => $tenant->id, 'provider' => 'gemini', 'model' => 'flash', 'input_tokens' => $in, 'output_tokens' => 500, 'latency_ms' => 90, 'status' => 'ok', 'created_at' => now()]);
    }
    for ($i = 0; $i < 3; $i++) {
        DB::table('otp_challenges')->insert(['tenant_id' => $tenant->id, 'phone' => '0171111111'.$i, 'code_hash' => str_repeat('a', 64), 'expires_at' => now()->addMinutes(5), 'created_at' => now(), 'updated_at' => now()]);
    }

    // No unit cost yet: counts are shown, cost is not guessed.
    $first = $this->getJson('/api/v1/platform/usage', $h)->assertOk()->json('data');
    expect($first['restaurants'][0]['ai_calls'])->toBe(2)->and($first['restaurants'][0]['ai_tokens'])->toBe(4000)->and($first['restaurants'][0]['sms_sent'])->toBe(3)
        ->and($first['totals']['ai_cost_minor'])->toBeNull()->and($first['totals']['sms_cost_minor'])->toBeNull();

    $this->patchJson('/api/v1/platform/settings', ['unit_cost_sms_minor' => 50, 'unit_cost_ai_1k_tokens_minor' => 200], $h)->assertOk();
    $totals = $this->getJson('/api/v1/platform/usage', $h)->json('data.totals');
    expect($totals['sms_cost_minor'])->toBe(150)->and($totals['ai_cost_minor'])->toBe(800);

    $ai = $this->getJson("/api/v1/platform/usage/records?kind=ai&restaurant_id=$rid", $h)->assertOk();
    expect($ai->json('total'))->toBe(2)->and($ai->json('data'))->toHaveCount(2);
    $sms = $this->getJson("/api/v1/platform/usage/records?kind=sms&restaurant_id=$rid", $h)->assertOk();
    expect($sms->json('total'))->toBe(3)->and($sms->json('data.0.label'))->toStartWith('***');

    $this->getJson('/api/v1/platform/usage', staffWith(['finance.view']))->assertForbidden();
});

it('collects an invoice online with the mock gateway, records one flagged test payment, and keeps it out of cash', function () {
    $h = platformHeaders();
    $owner = signupOwner('Cafe Rio');
    $rid = (string) Tenant::query()->latest('id')->value('public_id');
    $invoice = $this->postJson('/api/v1/platform/invoices', ['restaurant' => $rid, 'kind' => 'setup', 'lines' => [['description' => 'Onboarding', 'qty' => 1, 'unit_minor' => 50000]]], $h)->assertCreated()->json('data.id');

    $start = $this->postJson("/api/v1/dashboard/help/invoices/$invoice/pay", [], $owner)->assertCreated();
    $attempt = $start->json('data.id');
    expect($start->json('data.is_test'))->toBeTrue()->and($start->json('data.amount_minor'))->toBe(50000);
    expect($this->postJson("/api/v1/dashboard/help/invoices/$invoice/pay", [], $owner)->json('data.id'))->toBe($attempt);

    // Asking before the payer has paid changes nothing.
    $this->postJson("/api/v1/dashboard/help/payments/$attempt/check", [], $owner)->assertOk()->assertJsonPath('data.status', 'initiated');
    $this->getJson("/api/v1/platform/invoices/$invoice", $h)->assertJsonPath('data.status', 'open');
    expect(DB::table('platform_payments')->count())->toBe(0);

    $this->postJson("/api/v1/dashboard/help/payments/$attempt/mock", ['outcome' => 'paid'], $owner)->assertOk();
    $this->postJson("/api/v1/dashboard/help/payments/$attempt/check", [], $owner)->assertOk()->assertJsonPath('data.status', 'paid');
    $this->postJson("/api/v1/dashboard/help/payments/$attempt/check", [], $owner)->assertOk()->assertJsonPath('data.status', 'paid');

    expect(DB::table('platform_payments')->count())->toBe(1)->and((bool) DB::table('platform_payments')->value('is_test'))->toBeTrue();
    $this->getJson("/api/v1/platform/invoices/$invoice", $h)->assertJsonPath('data.status', 'paid');
    expect($this->getJson('/api/v1/platform/overview', $h)->json('data.finance.collected_total_minor'))->toBe(0);

    $payment = DB::table('platform_payments')->value('public_id');
    $this->postJson("/api/v1/platform/payments/$payment/refunds", ['amount_minor' => 100, 'reason' => 'Test'], $h)->assertUnprocessable();

    // Another restaurant cannot see or drive this attempt.
    $other = signupOwner('Other Cafe');
    $this->getJson("/api/v1/dashboard/help/payments/$attempt", $other)->assertNotFound();
    $this->postJson("/api/v1/dashboard/help/payments/$attempt/mock", ['outcome' => 'failed'], $other)->assertNotFound();
});

it('does not start a payment while SSLCommerz is chosen but not connected', function () {
    $h = platformHeaders();
    $owner = signupOwner('Cafe Two');
    $rid = (string) Tenant::query()->latest('id')->value('public_id');
    $invoice = $this->postJson('/api/v1/platform/invoices', ['restaurant' => $rid, 'kind' => 'setup', 'lines' => [['description' => 'Onboarding', 'qty' => 1, 'unit_minor' => 1000]]], $h)->assertCreated()->json('data.id');
    $this->patchJson('/api/v1/platform/settings', ['payment_provider' => 'sslcommerz'], $h)->assertOk();

    $this->postJson("/api/v1/dashboard/help/invoices/$invoice/pay", [], $owner)->assertUnprocessable();
    expect(DB::table('platform_payment_attempts')->count())->toBe(0);
});
