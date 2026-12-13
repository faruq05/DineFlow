<?php

use App\Modules\Ordering\BillCalculator;
use App\Modules\Tenancy\Models\Tenant;

it('applies the restaurant charges in order, on the food price or on the running total', function () {
    $totals = BillCalculator::totals(10000, 'BDT', [
        ['name' => 'Service', 'rate_bps' => 1000, 'on' => 'food'],
        ['name' => 'VAT on food', 'rate_bps' => 500, 'on' => 'food'],
        ['name' => 'Levy', 'rate_bps' => 1000, 'on' => 'running'],
    ]);

    expect(array_column($totals['charges'], 'amount'))->toBe([1000, 500, 1150])
        ->and($totals['total'])->toBe(12650);
});

it('adds nothing when the restaurant has no charges', function () {
    expect(BillCalculator::totals(10000, 'BDT', []))->toBe(['subtotal' => 10000, 'charges' => [], 'total' => 10000]);
});

it('reads the old fixed rates until the restaurant saves its own list', function () {
    $tenant = new Tenant(['settings' => ['tax_bps' => 750, 'service_charge_bps' => 0]]);

    expect($tenant->charges())->toBe([['name' => 'VAT', 'rate_bps' => 750, 'on' => 'running']]);
});

it('keeps different rates apart when adding up orders', function () {
    $line = fn (int $rate, int $amount) => ['name' => 'VAT', 'rate_bps' => $rate, 'amount' => $amount];

    expect(BillCalculator::combine([[$line(500, 10)], [$line(500, 20)], [$line(750, 5)], null]))
        ->toBe([$line(500, 30), $line(750, 5)]);
});

it('rejects a charge list that is too long, unnamed or out of range', function () {
    $s = dinerSetup();
    foreach ([
        [['name' => '', 'rate_bps' => 100, 'on' => 'food']],
        [['name' => 'VAT', 'rate_bps' => 9000, 'on' => 'food']],
        [['name' => 'VAT', 'rate_bps' => 100, 'on' => 'total']],
        array_map(fn ($n) => ['name' => "C$n", 'rate_bps' => 1, 'on' => 'food'], range(1, 7)),
    ] as $charges) {
        $this->patchJson('/api/v1/dashboard/settings', ['charges' => $charges], $s['h'])->assertStatus(422);
    }
});
