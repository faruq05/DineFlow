<?php

use App\Modules\PlatformFinance\Billing;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Support\Facades\DB;

// Reuses platformHeaders / platformAdmin / generatedPassword / staffWith / signupOwner from the other platform tests.

function newPlan(array $h, string $code = 'growth', array $prices = ['month' => 100000, 'quarter' => 270000, 'year' => 1000000]): int
{
    return test()->postJson('/api/v1/platform/plans', [
        'code' => $code, 'name' => ucfirst($code), 'prices' => $prices, 'features' => ['ai_waiter'], 'limits' => ['tables' => 20, 'staff_accounts' => null],
    ], $h)->assertCreated()->json('data.id');
}

function restaurantId(string $name): string
{
    signupOwner($name);

    return (string) Tenant::query()->latest('id')->value('public_id');
}

it('creates and edits plans with prices, limits and features, and refuses bad input', function () {
    $h = platformHeaders();
    $id = newPlan($h);
    $res = $this->getJson('/api/v1/platform/plans', $h)->assertOk();
    expect($res->json('data.0.prices.quarter'))->toBe(270000)->and($res->json('data.0.limits.tables'))->toBe(20)->and($res->json('data.0.limits.staff_accounts'))->toBeNull();
    $this->patchJson("/api/v1/platform/plans/$id", ['code' => 'growth', 'name' => 'Growth+', 'prices' => ['month' => 120000], 'features' => []], $h)->assertOk()
        ->assertJsonPath('data.prices', ['month' => 120000])->assertJsonPath('data.name', 'Growth+');
    $this->postJson('/api/v1/platform/plans', ['code' => 'growth', 'name' => 'Dup', 'prices' => ['month' => 1]], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/plans', ['code' => 'x1', 'name' => 'Bad', 'prices' => ['week' => 5]], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/plans', ['code' => 'x2', 'name' => 'Free', 'prices' => ['month' => null]], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/plans', ['code' => 'x3', 'name' => 'Bad', 'prices' => ['month' => 5], 'limits' => ['nonsense' => 1]], $h)->assertUnprocessable();
});

it('assigns a subscription, bills the first period once and keeps one live subscription per restaurant', function () {
    $h = platformHeaders();
    $plan = newPlan($h);
    $rid = restaurantId('Alpha Grill');
    $sub = $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'quarter', 'discount_percent' => 10], $h)->assertCreated()
        ->assertJsonPath('data.price_minor', 243000)->assertJsonPath('data.monthly_minor', 81000)->assertJsonPath('data.status', 'active');
    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'month'], $h)->assertUnprocessable();
    $invoices = $this->getJson('/api/v1/platform/invoices', $h)->assertOk()->assertJsonCount(1, 'data');
    expect($invoices->json('data.0.total_minor'))->toBe(243000)->and($invoices->json('data.0.status'))->toBe('open')->and($invoices->json('data.0.number'))->toStartWith('INV-'.now()->format('Y'));
    $this->getJson("/api/v1/platform/restaurants/$rid/billing", $h)->assertOk()->assertJsonPath('data.subscription.id', $sub->json('data.id'))->assertJsonPath('data.totals.outstanding_minor', 243000);
});

it('uses a custom price as is and rejects a plan without a price for the interval', function () {
    $h = platformHeaders();
    $plan = newPlan($h, 'solo', ['month' => 50000]);
    $rid = restaurantId('Beta Kitchen');
    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'year'], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'month', 'custom_price_minor' => 30000], $h)->assertCreated()->assertJsonPath('data.price_minor', 30000);
    expect(DB::table('platform_invoices')->value('total_minor'))->toBe(30000);
});

it('takes payments up to the balance, settles the invoice and refunds only what was paid', function () {
    $h = platformHeaders();
    $plan = newPlan($h);
    $rid = restaurantId('Alpha Grill');
    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'month'], $h)->assertCreated();
    $inv = (string) DB::table('platform_invoices')->value('public_id');
    $this->postJson("/api/v1/platform/invoices/$inv/payments", ['amount_minor' => 100001, 'method' => 'cash'], $h)->assertUnprocessable();
    $this->postJson("/api/v1/platform/invoices/$inv/payments", ['amount_minor' => 40000, 'method' => 'bank', 'reference' => 'TRX1'], $h)->assertCreated()
        ->assertJsonPath('data.status', 'open')->assertJsonPath('data.balance_minor', 60000);
    $this->postJson("/api/v1/platform/invoices/$inv/payments", ['amount_minor' => 60000, 'method' => 'mfs'], $h)->assertCreated()
        ->assertJsonPath('data.status', 'paid')->assertJsonPath('data.balance_minor', 0);
    $this->postJson("/api/v1/platform/invoices/$inv/payments", ['amount_minor' => 1, 'method' => 'cash'], $h)->assertUnprocessable();

    $pay = (string) DB::table('platform_payments')->orderBy('id')->value('public_id');
    $this->postJson("/api/v1/platform/payments/$pay/refunds", ['amount_minor' => 40001, 'reason' => 'x'], $h)->assertUnprocessable();
    $this->postJson("/api/v1/platform/payments/$pay/refunds", ['amount_minor' => 15000, 'reason' => 'Service credit'], $h)->assertCreated()->assertJsonPath('data.refunded_minor', 15000);
    $this->postJson("/api/v1/platform/payments/$pay/refunds", ['amount_minor' => 25001, 'reason' => 'too much'], $h)->assertUnprocessable();
    $this->postJson("/api/v1/platform/invoices/$inv/void", ['reason' => 'mistake'], $h)->assertUnprocessable(); // has payments

    $overview = $this->getJson('/api/v1/platform/overview', $h)->assertOk()->json('data.finance');
    expect($overview['collected_total_minor'])->toBe(85000)->and($overview['outstanding_minor'])->toBe(0)->and($overview['mrr_minor'])->toBe(100000)
        ->and($overview['expenses_minor'])->toBeNull()->and($overview['net_profit_minor'])->toBeNull();
});

it('issues one-off invoices, voids unpaid ones and counts them as receivables, not revenue collected', function () {
    $h = platformHeaders();
    $rid = restaurantId('Alpha Grill');
    $res = $this->postJson('/api/v1/platform/invoices', ['restaurant' => $rid, 'kind' => 'setup', 'lines' => [['description' => 'Onboarding', 'qty' => 2, 'unit_minor' => 25000]], 'discount_minor' => 10000], $h)->assertCreated()
        ->assertJsonPath('data.total_minor', 40000);
    $this->postJson('/api/v1/platform/invoices', ['restaurant' => $rid, 'kind' => 'subscription', 'lines' => [['description' => 'x', 'qty' => 1, 'unit_minor' => 5]]], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/invoices', ['restaurant' => $rid, 'kind' => 'other', 'lines' => [['description' => 'x', 'qty' => 1, 'unit_minor' => 5]], 'discount_minor' => 6], $h)->assertUnprocessable();
    $finance = $this->getJson('/api/v1/platform/overview', $h)->json('data.finance');
    expect($finance['outstanding_minor'])->toBe(40000)->and($finance['collected_total_minor'])->toBe(0)->and($finance['mrr_minor'])->toBe(0);
    $this->postJson('/api/v1/platform/invoices/'.$res->json('data.id').'/void', ['reason' => 'Raised by mistake'], $h)->assertOk()->assertJsonPath('data.status', 'void')->assertJsonPath('data.balance_minor', 0);
    expect($this->getJson('/api/v1/platform/overview', $h)->json('data.finance.outstanding_minor'))->toBe(0);
});

it('runs the daily cycle once per period: renews, marks overdue past due, ends cancelled subscriptions', function () {
    $h = platformHeaders();
    $plan = newPlan($h);
    $a = restaurantId('Alpha Grill');
    $b = restaurantId('Beta Kitchen');
    $subA = $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $a, 'plan_id' => $plan, 'interval' => 'month'], $h)->json('data.id');
    $subB = $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $b, 'plan_id' => $plan, 'interval' => 'month'], $h)->json('data.id');
    $this->postJson("/api/v1/platform/subscriptions/$subB/cancel", ['reason' => 'Closing down'], $h)->assertOk()->assertJsonPath('data.cancel_at_period_end', true);
    DB::table('platform_subscriptions')->update(['current_period_end' => now()->subHour()]);

    $billing = new Billing;
    expect($billing->runCycle())->toMatchArray(['renewed' => 1, 'ended' => 1]);
    expect($billing->runCycle())->toMatchArray(['renewed' => 0, 'ended' => 0]);
    expect(DB::table('platform_invoices')->where('subscription_id', $subA)->count())->toBe(2)
        ->and(DB::table('platform_subscriptions')->where('id', $subB)->value('status'))->toBe('canceled');

    DB::table('platform_invoices')->where('subscription_id', $subA)->update(['due_at' => now()->subDay()]);
    expect($billing->runCycle()['past_due'])->toBe(1);
    expect(DB::table('platform_subscriptions')->where('id', $subA)->value('status'))->toBe('past_due');
    $this->getJson('/api/v1/platform/overview', $h)->assertJsonPath('data.finance.subscriptions.past_due', 1);
    foreach (DB::table('platform_invoices')->where('subscription_id', $subA)->get() as $i) {
        $this->postJson("/api/v1/platform/invoices/{$i->public_id}/payments", ['amount_minor' => (int) $i->total_minor, 'method' => 'cash'], $h)->assertCreated();
    }
    expect(DB::table('platform_subscriptions')->where('id', $subA)->value('status'))->toBe('active');
});

it('changes plans with a history entry, and lets the next price apply from the next invoice', function () {
    $h = platformHeaders();
    $small = newPlan($h, 'small', ['month' => 50000]);
    $big = newPlan($h, 'big', ['month' => 150000]);
    $rid = restaurantId('Alpha Grill');
    $sub = $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $small, 'interval' => 'month'], $h)->json('data.id');
    $this->patchJson("/api/v1/platform/subscriptions/$sub", ['plan_id' => $big], $h)->assertOk()->assertJsonPath('data.price_minor', 150000)->assertJsonPath('data.plan', 'Big');
    $this->patchJson("/api/v1/platform/subscriptions/$sub", ['plan_id' => $small], $h)->assertOk();
    $types = collect($this->getJson("/api/v1/platform/restaurants/$rid/billing", $h)->json('data.events'))->pluck('type')->all();
    expect($types)->toContain('created', 'upgraded', 'downgraded');
    expect(DB::table('platform_invoices')->value('total_minor'))->toBe(50000); // the first invoice keeps its snapshot
});

it('keeps billing behind its own permissions', function () {
    $h = platformHeaders();
    $plan = newPlan($h);
    $rid = restaurantId('Alpha Grill');
    $viewer = staffWith(['plans.view', 'overview.view']);
    $this->getJson('/api/v1/platform/plans', $viewer)->assertOk();
    $this->postJson('/api/v1/platform/plans', ['code' => 'zz', 'name' => 'ZZ', 'prices' => ['month' => 5]], $viewer)->assertForbidden();
    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'month'], $viewer)->assertForbidden();
    $this->getJson('/api/v1/platform/invoices', $viewer)->assertForbidden();
    $this->getJson('/api/v1/platform/overview', $viewer)->assertOk()->assertJsonPath('data.finance', null);

    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'month'], $h)->assertCreated();
    $cashier = staffWith(['payments.view', 'payments.record'], 'cash@dineflow.test');
    $inv = (string) DB::table('platform_invoices')->value('public_id');
    $this->postJson("/api/v1/platform/invoices/$inv/payments", ['amount_minor' => 1000, 'method' => 'cash'], $cashier)->assertCreated();
    $pay = (string) DB::table('platform_payments')->value('public_id');
    $this->postJson("/api/v1/platform/payments/$pay/refunds", ['amount_minor' => 100, 'reason' => 'x'], $cashier)->assertForbidden();
    // Restaurant staff never reach any of it.
    $owner = signupOwner('Gamma Grill');
    $this->getJson('/api/v1/platform/invoices', $owner)->assertForbidden();
    $this->getJson('/api/v1/platform/plans', $owner)->assertForbidden();
});
