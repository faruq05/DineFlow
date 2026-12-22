<?php

use App\Support\Mail\EmailProvider;

// Reuses placeOrder / serve / staffHeaders from BillingAndFloorTest and dinerSetup from OrderingTest.

function recordingMail(): object
{
    $mail = new class implements EmailProvider
    {
        /** @var list<array{to: string, subject: string, text: string}> */
        public array $sent = [];

        public bool $fail = false;

        public function send(string $to, string $subject, string $text): void
        {
            if ($this->fail) {
                throw new RuntimeException('smtp down');
            }
            $this->sent[] = ['to' => $to, 'subject' => $subject, 'text' => $text];
        }
    };
    app()->instance(EmailProvider::class, $mail);

    return $mail;
}

function settleCash(array $s, string $orderId): void
{
    serve($s, $orderId);
    $waiter = staffHeaders('waiter');
    $bill = test()->getJson('/api/v1/dashboard/bills', $waiter)->json('data.0');
    test()->postJson("/api/v1/dashboard/bills/{$bill['id']}/settle", ['method' => 'cash'], $waiter + ['Idempotency-Key' => 'receipt-settle-1'])->assertOk();
}

it('refuses a receipt before the table has paid and sends nothing', function () {
    $s = dinerSetup();
    $mail = recordingMail();
    $order = placeOrder($s, 'key-receipt-0001');

    $this->postJson("/api/v1/t/{$s['token']}/orders/{$order['id']}/receipt", ['email' => 'guest@example.com'], ['X-Track-Token' => $order['track']])
        ->assertStatus(409);
    expect($mail->sent)->toBe([]);
});

it('emails the settled receipt to the address given, once the table has paid', function () {
    $s = dinerSetup();
    $mail = recordingMail();
    $order = placeOrder($s, 'key-receipt-0002');
    settleCash($s, $order['id']);

    $this->postJson("/api/v1/t/{$s['token']}/orders/{$order['id']}/receipt", ['email' => 'guest@example.com'], ['X-Track-Token' => $order['track']])
        ->assertOk()->assertJsonPath('ok', true);

    expect($mail->sent)->toHaveCount(1)
        ->and($mail->sent[0]['to'])->toBe('guest@example.com')
        ->and($mail->sent[0]['subject'])->toContain('Your receipt from')
        ->and($mail->sent[0]['text'])->toContain('Total paid: BDT '.number_format($order['total'] / 100, 2));
});

it('does not email a receipt without the order track token', function () {
    $s = dinerSetup();
    $mail = recordingMail();
    $order = placeOrder($s, 'key-receipt-0003');
    settleCash($s, $order['id']);

    $this->postJson("/api/v1/t/{$s['token']}/orders/{$order['id']}/receipt", ['email' => 'guest@example.com'], ['X-Track-Token' => 'wrong'])
        ->assertNotFound();
    expect($mail->sent)->toBe([]);
});

it('rejects a malformed address and reports a failed send without a fake success', function () {
    $s = dinerSetup();
    $mail = recordingMail();
    $order = placeOrder($s, 'key-receipt-0004');
    settleCash($s, $order['id']);
    $url = "/api/v1/t/{$s['token']}/orders/{$order['id']}/receipt";

    $this->postJson($url, ['email' => 'not-an-address'], ['X-Track-Token' => $order['track']])->assertStatus(422);

    $mail->fail = true;
    $this->postJson($url, ['email' => 'guest@example.com'], ['X-Track-Token' => $order['track']])->assertStatus(503);
});
