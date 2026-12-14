<?php

use App\Modules\Marketing\Models\GuestContact;
use App\Support\Mail\EmailProvider;

function newCoupon(array $s, array $over = []): string
{
    return test()->postJson('/api/v1/dashboard/coupons', $over + ['kind' => 'percent', 'value' => 1000, 'expires_on' => now()->addDays(5)->toDateString()], $s['h'])
        ->assertCreated()->json('data.code');
}

it('applies a coupon once, on the server, and gives it back when the order is cancelled', function () {
    $s = dinerSetup('Alpha Grill');
    $other = dinerSetup('Beta Kitchen');
    $code = newCoupon($s);
    $quote = fn (array $shop, string $c) => $this->postJson("/api/v1/t/{$shop['token']}/quote", ['lines' => [['item_id' => $shop['tea'], 'qty' => 2]], 'coupon' => $c]);

    $totals = $quote($s, strtolower($code))->assertOk()->json('totals');
    expect($totals['discount'])->toBe((int) round($totals['subtotal'] * 0.1));
    $quote($other, $code)->assertStatus(422);

    // Two guests, each with two teas in their own cart (the quote above is for two teas) and their own verified phone.
    $teas = function (string $phone) use ($s) {
        $guest = guestAt($s['token']);
        $lines = test()->postJson("/api/v1/t/{$s['token']}/cart", ['item_id' => $s['tea'], 'qty' => 2], $guest)->assertCreated()->json('lines');
        $ids = array_column(array_filter($lines, fn ($l) => $l['mine']), 'id');

        return ['guest' => $guest, 'ids' => $ids, 'phone' => $phone, 'verification' => verifyPhone($s['token'], $guest, $phone)];
    };
    $first = $teas('01712345678');
    $second = $teas('01812345678');
    $place = fn (array $cart, string $key, ?string $coupon) => $this->postJson("/api/v1/t/{$s['token']}/orders",
        array_merge(orderBody($cart, $cart['verification']), ['phone' => $cart['phone'], 'coupon' => $coupon]), $cart['guest'] + ['Idempotency-Key' => $key]);
    $order = $place($first, 'key-coupon-0001', $code)->assertCreated()->assertJsonPath('order.totals.discount', $totals['discount'])->assertJsonPath('order.totals.total', $totals['total']);
    $place($first, 'key-coupon-0001', $code)->assertOk(); // a retry is not a second use
    $place($second, 'key-coupon-0002', $code)->assertStatus(422);
    $this->deleteJson("/api/v1/dashboard/coupons/$code", [], $s['h'])->assertStatus(409);

    $this->patchJson('/api/v1/dashboard/orders/'.$order->json('order.id').'/status', ['status' => 'Cancelled'], $s['h'])->assertOk();
    $quote($s, $code)->assertOk();

    $this->travel(6)->days();
    $quote($s, $code)->assertStatus(422);
});

it('keeps coupons with their owner', function () {
    $a = dinerSetup('Alpha Grill');
    $b = dinerSetup('Beta Kitchen');
    $code = newCoupon($a, ['code' => 'WELCOME10']);

    $this->getJson('/api/v1/dashboard/marketing', $a['h'])->assertOk()->assertJsonPath('data.coupons.0.code', $code);
    $this->getJson('/api/v1/dashboard/marketing', $b['h'])->assertOk()->assertJsonCount(0, 'data.coupons');
    $this->deleteJson("/api/v1/dashboard/coupons/$code", [], $b['h'])->assertNotFound();
    $this->getJson('/api/v1/dashboard/marketing', staffHeaders('waiter'))->assertForbidden();
});

it('emails a coupon once, days after the visit, only to guests who agreed', function () {
    $mail = new class implements EmailProvider
    {
        public array $sent = [];

        public function send(string $to, string $subject, string $text): void
        {
            $this->sent[] = [$to, $text];
        }
    };
    app()->instance(EmailProvider::class, $mail);
    $s = dinerSetup();
    $place = function (string $phone, string $key, array $extra) use ($s) {
        $cart = guestWithCart($s);

        return $this->postJson("/api/v1/t/{$s['token']}/orders",
            array_merge(orderBody($cart, verifyPhone($s['token'], $cart['guest'], $phone)), ['phone' => $phone], $extra), $cart['guest'] + ['Idempotency-Key' => $key])->assertCreated();
    };
    $place('01711111111', 'key-follow-0001', ['email' => 'yes@example.test', 'consent' => true]);
    $place('01722222222', 'key-follow-0002', ['email' => 'no@example.test', 'consent' => false]);

    $run = fn () => $this->postJson('/api/v1/dashboard/follow-up/send', [], $s['h'])->assertOk()->json('data.sent');
    $this->travel(8)->days();
    expect($run())->toBe(0); // off until the owner turns it on
    $this->patchJson('/api/v1/dashboard/follow-up', ['enabled' => true, 'after_days' => 7, 'percent' => 10, 'valid_days' => 30], $s['h'])->assertOk();
    expect($run())->toBe(1)->and($run())->toBe(0);
    expect($mail->sent)->toHaveCount(1)->and($mail->sent[0][0])->toBe('yes@example.test');

    preg_match('/Coupon code: (\w+)/', $mail->sent[0][1], $code);
    $this->postJson("/api/v1/t/{$s['token']}/quote", ['lines' => [['item_id' => $s['tea'], 'qty' => 1]], 'coupon' => $code[1]])->assertOk();

    preg_match('#/api/v1/unsubscribe/(\w+)#', $mail->sent[0][1], $link);
    $this->get("/api/v1/unsubscribe/{$link[1]}")->assertOk(); // looking does not unsubscribe
    expect(GuestContact::query()->withoutGlobalScope('tenant')->whereNotNull('consent_at')->count())->toBe(1);
    $this->post("/api/v1/unsubscribe/{$link[1]}")->assertOk();
    expect(GuestContact::query()->withoutGlobalScope('tenant')->whereNotNull('consent_at')->count())->toBe(0);
});
