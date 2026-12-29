<?php

use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    config(['dineflow.credentials_key' => 'base64:'.base64_encode(str_repeat('k', 32))]);
    Http::swap(new Factory);
});

/** Signs up, saves a sandbox store, orders a burger and serves it. */
function paidSetup(): array
{
    $pw = 'pw-'.bin2hex(random_bytes(6));
    $s = dinerSetup();
    onlinePayments(true);
    test()->putJson('/api/v1/dashboard/payment-account', ['store_id' => 'shop', 'store_password' => $pw, 'is_sandbox' => true, 'is_active' => true], $s['h'])->assertOk()->assertJsonMissing(['store_password' => $pw]);

    return $s + ['pw' => $pw];
}

it('keeps the store password encrypted and to the owner of that restaurant', function () {
    $s = paidSetup();
    expect(DB::table('payment_accounts')->value('store_password'))->not->toContain($s['pw']);
    $this->getJson('/api/v1/dashboard/payment-account', $s['h'])->assertOk()->assertJsonPath('data.password_hint', substr($s['pw'], -4));

    $other = dinerSetup('Other Place');
    $this->getJson('/api/v1/dashboard/payment-account', $other['h'])->assertOk()->assertJsonPath('data.configured', false);
    $this->deleteJson('/api/v1/dashboard/payment-account', [], $other['h'])->assertOk();
    expect(DB::table('payment_accounts')->count())->toBe(1);
});

it('tests the connection against the sandbox', function () {
    $s = paidSetup();
    Http::fake(['sandbox.sslcommerz.com/*' => Http::sequence()->push(['APIConnect' => 'DONE'])->push(['APIConnect' => 'FAILED'])]);
    $this->postJson('/api/v1/dashboard/payment-account/test', [], $s['h'])->assertOk()->assertJsonPath('data.ok', true);
    $this->postJson('/api/v1/dashboard/payment-account/test', [], $s['h'])->assertOk()->assertJsonPath('data.ok', false);
});

it('takes money only when SSLCommerz itself says so, and only for a signed notice', function () {
    $s = paidSetup();
    $pw = $s['pw'];
    $cart = guestWithCart($s);
    $res = $this->postJson("/api/v1/t/{$s['token']}/orders", orderBody($cart, verifyPhone($s['token'], $cart['guest'])), $cart['guest'] + ['Idempotency-Key' => 'order-ssl-001'])->assertCreated();
    $order = ['id' => $res->json('order.id'), 'track' => $res->json('track_token')];
    foreach (['Accepted', 'Preparing', 'Ready', 'Served'] as $status) {
        $this->patchJson("/api/v1/dashboard/orders/{$order['id']}/status", ['status' => $status], $s['h'])->assertOk();
    }

    Http::fake(['sandbox.sslcommerz.com/gwprocess/*' => Http::response(['status' => 'SUCCESS', 'GatewayPageURL' => 'https://sandbox.sslcommerz.com/pay/abc'])]);
    $started = $this->postJson("/api/v1/t/{$s['token']}/orders/{$order['id']}/payments", [], ['X-Track-Token' => $order['track'], 'Idempotency-Key' => 'pay-ssl-0001'])
        ->assertCreated()->assertJsonPath('redirect_url', 'https://sandbox.sslcommerz.com/pay/abc');
    $ref = DB::table('payments')->value('provider_ref');
    $amount = number_format($started->json('payment.amount') / 100, 2, '.', '');
    // The test gateway's confirm route is closed once a real store is on.
    $this->postJson("/api/v1/t/{$s['token']}/orders/{$order['id']}/payments/{$started->json('payment.id')}/confirm", ['outcome' => 'success'], ['X-Track-Token' => $order['track']])->assertNotFound();

    $sign = function (array $data) use ($pw) {
        $all = $data + ['store_passwd' => md5($pw)];
        ksort($all);

        return $data + ['verify_key' => implode(',', array_keys($data)), 'verify_sign' => md5(implode('&', array_map(fn ($k, $v) => "$k=$v", array_keys($all), $all)))];
    };
    $this->post('/api/v1/webhooks/sslcommerz/ipn', ['tran_id' => $ref, 'val_id' => 'v1', 'verify_key' => 'tran_id', 'verify_sign' => 'bad'])->assertForbidden();

    $valid = ['status' => 'VALID', 'tran_id' => $ref, 'currency_type' => 'BDT', 'currency_amount' => $amount, 'amount' => $amount, 'bank_tran_id' => 'B1'];
    Http::swap(new Factory);
    Http::fake(['sandbox.sslcommerz.com/validator/*' => Http::sequence()->push(['currency_amount' => '1.00'] + $valid)->push($valid)]);
    // A wrong amount is not accepted.
    $this->post('/api/v1/webhooks/sslcommerz/ipn', $sign(['tran_id' => $ref, 'val_id' => 'v1']))->assertOk();
    expect(DB::table('payments')->value('status'))->toBe('Pending');

    $this->post('/api/v1/webhooks/sslcommerz/return', ['tran_id' => $ref, 'val_id' => 'v1'])->assertRedirectContains('/t/'.$s['token']);
    expect(DB::table('payments')->value('status'))->toBe('Paid')
        ->and(DB::table('payments')->value('provider_txn'))->toBe('B1')
        ->and(DB::table('orders')->value('payment_status'))->toBe('Paid');
    // Repeats change nothing and ask nothing.
    $this->post('/api/v1/webhooks/sslcommerz/ipn', $sign(['tran_id' => $ref, 'val_id' => 'v1']))->assertOk();
    Http::assertSentCount(2);
});
