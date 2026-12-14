<?php

it('charges each restaurant its own VAT percentage', function () {
    $quote = function (array $s, int $bps) {
        $this->patchJson('/api/v1/dashboard/settings', ['charges' => [['name' => 'VAT', 'rate_bps' => $bps, 'on' => 'running']]], $s['h'])->assertOk();

        return $this->postJson("/api/v1/t/{$s['token']}/quote", ['lines' => [['item_id' => $s['tea'], 'qty' => 3]]])->assertOk()->json('totals');
    };
    $a = dinerSetup('Urban Plate');
    $b = dinerSetup('Spice House');

    expect($quote($a, 750)['charges'][0])->toBe(['name' => 'VAT', 'rate_bps' => 750, 'amount' => 750])
        ->and($quote($b, 1500)['total'])->toBe(11499);
});

it('lets each restaurant pick which charges VAT covers', function () {
    $s = dinerSetup();
    $quote = function (array $charges) use ($s) {
        $this->patchJson('/api/v1/dashboard/settings', ['charges' => $charges], $s['h'])->assertOk();

        return $this->postJson("/api/v1/t/{$s['token']}/quote", ['lines' => [['item_id' => $s['tea'], 'qty' => 3]]])->assertOk()->json('totals');
    };
    $service = ['name' => 'Service charge', 'rate_bps' => 1000, 'on' => 'food'];
    $duty = ['name' => 'Supplementary duty', 'rate_bps' => 2000, 'on' => 'food'];
    $vat = fn (string $on) => ['name' => 'VAT', 'rate_bps' => 1000, 'on' => $on];
    $amount = fn (array $totals) => collect($totals['charges'])->firstWhere('name', 'VAT')['amount'];

    $food = $quote([$service, $duty, $vat('food')]);
    $base = $food['subtotal'];
    expect($amount($food))->toBe((int) round($base * 0.1))
        ->and($amount($quote([$service, $vat('running'), $duty])))->toBe((int) round($base * 1.1 * 0.1))
        ->and($amount($quote([$service, $duty, $vat('running')])))->toBe((int) round($base * 1.3 * 0.1));
});
