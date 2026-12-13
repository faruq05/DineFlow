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
