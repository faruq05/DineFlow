<?php

use App\Modules\Ordering\Guests\GuestTokens;
use App\Modules\Ordering\Guests\TableGuest;
use App\Modules\Ordering\Models\CartLine;

// Reuses dinerSetup / guestAt / guestWithCart / verifyPhone / orderBody from OrderingTest.

function cartOf(array $s, array $guest): array
{
    return test()->getJson("/api/v1/t/{$s['token']}/cart", $guest)->assertOk()->json('lines');
}

it('issues a guest token once and stores only its hash', function () {
    $s = dinerSetup();
    $token = test()->postJson("/api/v1/t/{$s['token']}/guests")->assertCreated()->json('guest_token');

    expect($token)->toMatch('/^[a-f0-9]{64}$/');
    $guest = TableGuest::query()->withoutGlobalScopes()->latest('id')->first();
    expect($guest->token_hash)->toBe(hash('sha256', $token))
        ->and($guest->token_hash)->not->toBe($token);
});

it('needs a guest token that belongs to this table for every cart call', function () {
    $s = dinerSetup();
    $this->getJson("/api/v1/t/{$s['token']}/cart")->assertStatus(401);
    $this->postJson("/api/v1/t/{$s['token']}/cart", ['item_id' => $s['tea'], 'qty' => 1])->assertStatus(401);
    $this->postJson("/api/v1/t/{$s['token']}/cart", ['item_id' => $s['tea'], 'qty' => 1], ['X-Guest-Token' => 'not-a-token'])->assertStatus(401);

    // Positive: the owner's own token works.
    $this->getJson("/api/v1/t/{$s['token']}/cart", guestAt($s['token']))->assertOk();
});

it('refuses a token from another table of the same restaurant', function () {
    $s = dinerSetup();
    $t2 = test()->postJson('/api/v1/dashboard/tables', ['name' => 'T2'], $s['h'])->json('data.id');
    $token2 = test()->postJson("/api/v1/dashboard/tables/$t2/qr", [], $s['h'])->json('qr_token');

    $guestAtT1 = guestAt($s['token']);
    $this->getJson("/api/v1/t/$token2/cart", $guestAtT1)->assertStatus(401);
    $this->getJson("/api/v1/t/$token2/cart", guestAt($token2))->assertOk();
});

it('lets only the guest who added a line change or remove it', function () {
    $s = dinerSetup();
    $owner = guestAt($s['token']);
    $other = guestAt($s['token']);
    $line = test()->postJson("/api/v1/t/{$s['token']}/cart", ['item_id' => $s['tea'], 'qty' => 1], $owner)->json('lines.0.id');

    $this->patchJson("/api/v1/t/{$s['token']}/cart/$line", ['qty' => 5], $other)->assertForbidden();
    $this->patchJson("/api/v1/t/{$s['token']}/cart/$line", ['qty' => 0], $other)->assertForbidden();
    expect(cartOf($s, $owner)[0]['qty'])->toBe(1)
        ->and(cartOf($s, $owner)[0]['mine'])->toBeTrue()
        ->and(cartOf($s, $other)[0]['mine'])->toBeFalse();

    // Positive: the owner can change and remove it.
    $this->patchJson("/api/v1/t/{$s['token']}/cart/$line", ['qty' => 3], $owner)->assertOk()->assertJsonPath('lines.0.qty', 3);
    $this->patchJson("/api/v1/t/{$s['token']}/cart/$line", ['qty' => 0], $owner)->assertOk()->assertJsonCount(0, 'lines');
});

it('places an order from the guest\'s own lines only, and leaves tablemates\' lines alone', function () {
    $s = dinerSetup();
    $mine = guestWithCart($s);
    $theirs = guestWithCart($s);
    $theirIds = $theirs['ids'];

    // Mine: ask for their lines too. The order is refused and nothing is taken.
    $v = verifyPhone($s['token'], $mine['guest']);
    $cheat = array_merge(orderBody($mine, $v), ['cart_line_ids' => array_merge($mine['ids'], $theirIds)]);
    $this->postJson("/api/v1/t/{$s['token']}/orders", $cheat, $mine['guest'] + ['Idempotency-Key' => 'key-own-0001'])->assertStatus(409);
    expect(CartLine::query()->whereIn('public_id', $theirIds)->count())->toBe(2);

    // Positive: my own lines make the order; theirs stay in the cart.
    $res = $this->postJson("/api/v1/t/{$s['token']}/orders", orderBody($mine, $v), $mine['guest'] + ['Idempotency-Key' => 'key-own-0002'])
        ->assertCreated()
        ->assertJsonPath('order.totals.subtotal', 129333)
        ->assertJsonCount(2, 'order.items');
    expect($res->json('order.id'))->not->toBeNull();
    expect(CartLine::query()->whereIn('public_id', $theirIds)->count())->toBe(2)
        ->and(count(cartOf($s, $theirs['guest'])))->toBe(2);
});

it('ignores items sent in the body and orders what the guest has in the cart', function () {
    $s = dinerSetup();
    $cart = guestWithCart($s);
    $body = orderBody($cart, verifyPhone($s['token'], $cart['guest']))
        + ['lines' => [['item_id' => $s['burger'], 'qty' => 50, 'choices' => ['patty' => ['single']]]]];

    $this->postJson("/api/v1/t/{$s['token']}/orders", $body, $cart['guest'] + ['Idempotency-Key' => 'key-body-0001'])
        ->assertCreated()
        ->assertJsonPath('order.totals.subtotal', 129333);
});

it('refuses an order when the verified phone is not the phone sent', function () {
    $s = dinerSetup();
    $cart = guestWithCart($s);
    $verification = verifyPhone($s['token'], $cart['guest'], '01712345678');

    $body = array_merge(orderBody($cart, $verification), ['phone' => '01812345678']);
    $this->postJson("/api/v1/t/{$s['token']}/orders", $body, $cart['guest'] + ['Idempotency-Key' => 'key-phone-0001'])->assertForbidden();

    // Positive: the verified number works.
    $this->postJson("/api/v1/t/{$s['token']}/orders", orderBody($cart, $verification), $cart['guest'] + ['Idempotency-Key' => 'key-phone-0002'])->assertCreated();
});

it('keeps the guest token secret from the cart payload', function () {
    $s = dinerSetup();
    $guest = guestWithCart($s)['guest'];
    $body = json_encode(test()->getJson("/api/v1/t/{$s['token']}/cart", $guest)->json());

    expect($body)->not->toContain($guest['X-Guest-Token'])
        ->and(app(GuestTokens::class))->toBeInstanceOf(GuestTokens::class);
});
