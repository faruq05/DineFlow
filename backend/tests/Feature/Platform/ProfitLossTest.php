<?php

use App\Modules\PlatformFinance\Recognition;
use Carbon\CarbonImmutable;

// Reuses platformHeaders / staffWith / signupOwner / newPlan / restaurantId from the other platform tests.

it('spreads an invoice total over its days so the shares add up to the total exactly', function () {
    // 31 days, 3100 minor units: 100 a day across January, none outside the window.
    $months = Recognition::byMonth([['id' => 1, 'tenant_id' => 1, 'total_minor' => 3100, 'period_start' => '2026-01-01', 'period_end' => '2026-02-01', 'cut_at' => null]], '2026-01-01', '2026-12-31');
    expect($months)->toBe(['2026-01' => 3100]);

    // 10 days with a remainder of 5: the first five days get one extra unit, and the total still matches.
    $sum = Recognition::byMonth([['id' => 2, 'tenant_id' => 1, 'total_minor' => 105, 'period_start' => '2026-03-01', 'period_end' => '2026-03-11', 'cut_at' => null]], '2026-01-01', '2026-12-31');
    expect($sum)->toBe(['2026-03' => 105]);
});

it('counts only the days inside the window', function () {
    // 31 days, 3100: January 1 to 15 is 15 days, so 1500 of it falls in this window.
    $part = Recognition::byMonth([['id' => 3, 'tenant_id' => 1, 'total_minor' => 3100, 'period_start' => '2026-01-01', 'period_end' => '2026-02-01', 'cut_at' => null]], '2026-01-01', '2026-01-15');
    expect($part)->toBe(['2026-01' => 1500]);
});

it('never counts a day twice when a plan changes part way through a period', function () {
    // A runs Jan 1 to Feb 1 (3100, 100 a day). B starts Jan 16 (3000 over 31 days). A stops on Jan 16, so it earns 15 days.
    $months = Recognition::byMonth([
        ['id' => 1, 'tenant_id' => 9, 'total_minor' => 3100, 'period_start' => '2026-01-01', 'period_end' => '2026-02-01', 'cut_at' => null],
        ['id' => 2, 'tenant_id' => 9, 'total_minor' => 3000, 'period_start' => '2026-01-16', 'period_end' => '2026-02-16', 'cut_at' => null],
    ], '2026-01-01', '2026-12-31');
    // Earned: A's 15 days (1500) plus B's 31 days (3000). A's 16 unused days (1600) are not earned, so nothing is counted twice.
    expect(array_sum($months))->toBe(4500);
    // January: A's 1500 plus B's share of Jan 16 to 31 (16 of its 31 days, 97 each).
    expect($months['2026-01'])->toBe(1500 + 16 * 97);
});

it('recognises nothing for a period cut off the day it starts, and the later period in full', function () {
    $months = Recognition::byMonth([
        ['id' => 1, 'tenant_id' => 4, 'total_minor' => 1000, 'period_start' => '2026-05-01', 'period_end' => '2026-06-01', 'cut_at' => null],
        ['id' => 2, 'tenant_id' => 4, 'total_minor' => 3000, 'period_start' => '2026-05-01', 'period_end' => '2026-06-01', 'cut_at' => null],
    ], '2026-01-01', '2026-12-31');
    expect(array_sum($months))->toBe(3000);
});

it('stops earning at an immediate cancellation and leaves the rest unearned', function () {
    // 3100 for a 31-day period, cancelled on Jan 11: 10 days of service = 1000 earned, 2100 stays unearned.
    $months = Recognition::byMonth([
        ['id' => 1, 'tenant_id' => 7, 'total_minor' => 3100, 'period_start' => '2026-01-01', 'period_end' => '2026-02-01', 'cut_at' => '2026-01-11'],
    ], '2026-01-01', '2026-12-31');
    expect($months)->toBe(['2026-01' => 1000]);
});

it('only lets staff with reports.view read profit and loss', function () {
    $this->getJson('/api/v1/platform/finance/profit-loss', staffWith(['finance.view'], 'pl1@dineflow.test'))->assertForbidden();
    $this->getJson('/api/v1/platform/finance/profit-loss', staffWith(['reports.view'], 'pl2@dineflow.test'))->assertOk();
    $this->getJson('/api/v1/platform/finance/profit-loss', ['Authorization' => 'Bearer nope'])->assertUnauthorized();
});

it('rejects an end date before the start, and a period longer than two years', function () {
    $h = platformHeaders();
    $this->getJson('/api/v1/platform/finance/profit-loss?from=2026-03-10&to=2026-03-01', $h)->assertUnprocessable();
    $this->getJson('/api/v1/platform/finance/profit-loss?from=2020-01-01&to=2026-03-01', $h)->assertUnprocessable();
});

it('reports earned subscription revenue and cost lines from the books, with a comparison period', function () {
    $h = platformHeaders();
    $plan = newPlan($h, 'pl-plan', ['month' => 100000]);
    $rid = restaurantId('Profit Grill');
    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'month'], $h)->assertCreated();

    $today = CarbonImmutable::now('UTC')->toDateString();
    $to = CarbonImmutable::now('UTC')->addDays(40)->toDateString();
    // The whole first period (one month, under 40 days) is recognised within this window, so it adds up to the price.
    $report = $this->getJson("/api/v1/platform/finance/profit-loss?from=$today&to=$to", $h)->assertOk();
    expect($report->json('data.totals.revenue.subscriptions_minor'))->toBe(100000)
        ->and($report->json('data.costs_set_up'))->toBeFalse()
        ->and($report->json('data.totals.net_profit_minor'))->toBeNull();

    $this->postJson('/api/v1/platform/finance/expenses', ['category_id' => expenseCategory('hosting'), 'description' => 'Server', 'amount_minor' => 30000, 'incurred_on' => $today], $h)->assertCreated();
    $now = $this->getJson("/api/v1/platform/finance/profit-loss?from=$today&to=$to", $h)->assertOk();
    expect($now->json('data.costs_set_up'))->toBeTrue()
        ->and($now->json('data.totals.direct_costs_minor'))->toBe(30000)
        ->and($now->json('data.totals.gross_profit_minor'))->toBe(70000)
        ->and($now->json('data.totals.net_profit_minor'))->toBe(70000)
        ->and($now->json('data.totals.margin_percent'))->toEqual(70)
        ->and($now->json('data.expenses.incurred_unpaid_minor'))->toBe(30000)
        ->and($now->json('data.cash.collected_minor'))->toBe(0);
});

it('lists the records behind each figure, and they add up to the figure', function () {
    $h = platformHeaders();
    $plan = newPlan($h, 'trace-plan', ['month' => 100000]);
    $rid = restaurantId('Trace Kitchen');
    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'month'], $h)->assertCreated();
    $today = CarbonImmutable::now('UTC')->toDateString();
    $to = CarbonImmutable::now('UTC')->addDays(40)->toDateString();
    $this->postJson('/api/v1/platform/finance/expenses', ['category_id' => expenseCategory('hosting'), 'description' => 'Trace server', 'amount_minor' => 30000, 'incurred_on' => $today], $h)->assertCreated();

    $report = $this->getJson("/api/v1/platform/finance/profit-loss?from=$today&to=$to", $h)->assertOk()->json('data');
    $subs = $this->getJson("/api/v1/platform/finance/profit-loss/records?line=subscriptions&from=$today&to=$to", $h)->assertOk()->json('data');
    expect(array_sum(array_column($subs, 'amount_minor')))->toBe($report['totals']['revenue']['subscriptions_minor'])
        ->and($subs[0]['number'])->toStartWith('INV-');
    $direct = $this->getJson("/api/v1/platform/finance/profit-loss/records?line=direct&from=$today&to=$to", $h)->assertOk()->json('data');
    expect(array_sum(array_column($direct, 'amount_minor')))->toBe($report['totals']['direct_costs_minor']);
    $this->getJson("/api/v1/platform/finance/profit-loss/records?line=nonsense&from=$today&to=$to", $h)->assertUnprocessable();
    $this->getJson("/api/v1/platform/finance/profit-loss/records?line=cash&from=$today&to=$to", staffWith(['finance.view'], 'tr1@dineflow.test'))->assertForbidden();
});
