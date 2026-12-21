<?php

use App\Modules\PlatformFinance\Ownership;
use Illuminate\Support\Facades\DB;

// Reuses platformHeaders / staffWith from the other platform tests.

function equityAccount(int $opening = 0, string $name = 'Bank'): int
{
    return DB::table('platform_accounts')->insertGetId([
        'name' => $name.' '.uniqid(), 'type' => 'bank', 'currency' => 'BDT', 'opening_balance_minor' => $opening,
        'is_active' => true, 'created_at' => now(), 'updated_at' => now(),
    ]);
}

function equityCategory(string $key): int
{
    return (int) DB::table('finance_categories')->where('key', $key)->value('id');
}

function equityIncome(int $account, int $amount, string $on): void
{
    DB::table('platform_incomes')->insert([
        'category_id' => equityCategory('other'), 'account_id' => $account, 'description' => 'Other income', 'amount_minor' => $amount,
        'currency' => 'BDT', 'received_on' => $on, 'status' => 'posted', 'created_at' => now(), 'updated_at' => now(),
    ]);
}

function equityHolder(array $h, string $name): int
{
    return test()->postJson('/api/v1/platform/shareholders', ['name' => $name], $h)->assertCreated()->json('data.id');
}

it('splits an amount by shares so the parts add up exactly', function () {
    expect(Ownership::split(100, [1 => 1, 2 => 2]))->toBe([1 => 33, 2 => 67]);
    // Three equal holders, 10 units: each gets 3 and the spare unit goes to the lowest id.
    expect(Ownership::split(10, [1 => 1, 2 => 1, 3 => 1]))->toBe([1 => 4, 2 => 3, 3 => 3]);
    expect(array_sum(Ownership::split(9999, [5 => 3, 6 => 7, 9 => 11])))->toBe(9999);
});

it('reads ownership from the ledger by date, and refuses a transfer the sender cannot cover', function () {
    $h = platformHeaders();
    $a = equityHolder($h, 'Asha');
    $b = equityHolder($h, 'Bilal');
    $this->postJson('/api/v1/platform/shareholders/issues', ['shareholder_id' => $a, 'shares' => 800, 'transacted_on' => '2026-01-10'], $h)->assertCreated();

    $this->postJson('/api/v1/platform/shareholders/transfers', ['from_shareholder_id' => $a, 'to_shareholder_id' => $b, 'shares' => 300, 'transacted_on' => '2026-02-01'], $h)->assertCreated();
    $rows = collect($this->getJson('/api/v1/platform/shareholders', $h)->assertOk()->json('data'));
    expect($rows->firstWhere('id', $a)['shares'])->toBe(500)
        ->and($rows->firstWhere('id', $b)['shares'])->toBe(300)
        ->and($rows->firstWhere('id', $b)['ownership_percent'])->toBe(37.5);

    // Asha sent 300 on 2026-02-01, so she held 500 on 2026-03-01 and cannot send 600.
    $this->postJson('/api/v1/platform/shareholders/transfers', ['from_shareholder_id' => $a, 'to_shareholder_id' => $b, 'shares' => 600, 'transacted_on' => '2026-03-01'], $h)
        ->assertUnprocessable()->assertJsonValidationErrors('shares');

    // Back-dated: on 2026-01-20 Asha held 800, so 900 is refused.
    $this->postJson('/api/v1/platform/shareholders/transfers', ['from_shareholder_id' => $a, 'to_shareholder_id' => $b, 'shares' => 900, 'transacted_on' => '2026-01-20'], $h)
        ->assertUnprocessable();
    $ledger = $this->getJson("/api/v1/platform/shareholders/{$a}/ledger", $h)->assertOk()->json();
    expect($ledger['shares'])->toBe(500)->and($ledger['data'])->toHaveCount(2);
});

it('records an investment as cash and shares, never as revenue', function () {
    $h = platformHeaders();
    $asha = equityHolder($h, 'Asha');
    $account = equityAccount(1000);

    $this->postJson('/api/v1/platform/shareholders/investments', [
        'shareholder_id' => $asha, 'account_id' => $account, 'amount_minor' => 50000, 'shares' => 10, 'invested_on' => '2026-03-05',
    ], $h)->assertCreated();

    $balance = collect($this->getJson('/api/v1/platform/finance/accounts', $h)->json('data'))->firstWhere('id', $account)['balance_minor'];
    expect($balance)->toBe(51000);
    $pl = $this->getJson('/api/v1/platform/finance/profit-loss?from=2026-03-01&to=2026-03-31', $h)->assertOk()->json('data');
    expect($pl['totals']['revenue']['total_minor'])->toBe(0);
    expect($this->getJson('/api/v1/platform/shareholders', $h)->json('capital_minor'))->toBe(50000);
    expect(collect($this->getJson('/api/v1/platform/shareholders', $h)->json('data'))->firstWhere('id', $asha)['shares'])->toBe(10);
});

it('pays a distribution by shares, only out of distributable profit, and leaves profit and loss alone', function () {
    $h = platformHeaders();
    $a = equityHolder($h, 'Asha');
    $b = equityHolder($h, 'Bilal');
    $this->postJson('/api/v1/platform/shareholders/issues', ['shareholder_id' => $a, 'shares' => 3, 'transacted_on' => '2026-01-01'], $h)->assertCreated();
    $this->postJson('/api/v1/platform/shareholders/issues', ['shareholder_id' => $b, 'shares' => 1, 'transacted_on' => '2026-01-01'], $h)->assertCreated();
    $account = equityAccount(0);
    equityIncome($account, 10000, '2026-03-10');

    // Net profit to 31 March is 10000. Declaring 6000 leaves 4000, so a further 4001 is refused.
    $id = $this->postJson('/api/v1/platform/shareholders/distributions', ['period_from' => '2026-03-01', 'period_to' => '2026-03-31', 'record_date' => '2026-03-31', 'amount_minor' => 6000], $h)
        ->assertCreated()->json('data.id');
    $this->postJson('/api/v1/platform/shareholders/distributions', ['period_from' => '2026-03-01', 'period_to' => '2026-03-31', 'record_date' => '2026-03-31', 'amount_minor' => 4001], $h)
        ->assertUnprocessable()->assertJsonValidationErrors('amount_minor');
    $dist = collect($this->getJson('/api/v1/platform/shareholders/distributions', $h)->json('data'))->firstWhere('id', $id);
    expect(collect($dist['payouts'])->sum('amount_minor'))->toBe(6000)
        ->and(collect($dist['payouts'])->firstWhere('shareholder', 'Asha')['amount_minor'])->toBe(4500)
        ->and($this->getJson('/api/v1/platform/shareholders/distributions', $h)->json('distributable_minor'))->toBe(4000);

    $this->postJson("/api/v1/platform/shareholders/distributions/{$id}/pay", ['account_id' => $account, 'paid_on' => '2026-04-02'], $h)->assertOk();
    $this->postJson("/api/v1/platform/shareholders/distributions/{$id}/pay", ['account_id' => $account, 'paid_on' => '2026-04-03'], $h)->assertUnprocessable();

    $balance = collect($this->getJson('/api/v1/platform/finance/accounts', $h)->json('data'))->firstWhere('id', $account)['balance_minor'];
    expect($balance)->toBe(4000);
    $pl = $this->getJson('/api/v1/platform/finance/profit-loss?from=2026-03-01&to=2026-03-31', $h)->assertOk()->json('data');
    expect($pl['totals']['net_profit_minor'])->toBe(10000);
});

it('accrues a percentage commission from the P&L, adds it to operating costs, and pays it from an account', function () {
    $h = platformHeaders();
    $account = equityAccount(0);
    equityIncome($account, 10000, '2026-03-10');

    $agreement = $this->postJson('/api/v1/platform/commissions/agreements', [
        'recipient' => 'Referral partner', 'type' => 'percent', 'basis' => 'revenue', 'rate_bp' => 1000, 'starts_on' => '2026-01-01',
    ], $h)->assertCreated()->json('data.id');

    $entry = $this->postJson("/api/v1/platform/commissions/agreements/{$agreement}/accrue", ['period_from' => '2026-03-01', 'period_to' => '2026-03-31'], $h)
        ->assertCreated()->json('data');
    expect($entry['basis_minor'])->toBe(10000)->and($entry['amount_minor'])->toBe(1000);

    // The same days cannot be accrued twice.
    $this->postJson("/api/v1/platform/commissions/agreements/{$agreement}/accrue", ['period_from' => '2026-03-15', 'period_to' => '2026-04-10'], $h)->assertUnprocessable();

    // Earned commission is an operating cost, so net profit falls by it. It is not a distribution.
    $pl = $this->getJson('/api/v1/platform/finance/profit-loss?from=2026-03-01&to=2026-03-31', $h)->assertOk()->json('data');
    expect($pl['totals']['net_profit_minor'])->toBe(9000);
    expect($this->getJson('/api/v1/platform/commissions/entries', $h)->json('outstanding_minor'))->toBe(1000);

    $this->postJson("/api/v1/platform/commissions/entries/{$entry['id']}/pay", ['account_id' => $account, 'paid_on' => '2026-04-05'], $h)->assertOk();
    expect($this->getJson('/api/v1/platform/commissions/entries', $h)->json('outstanding_minor'))->toBe(0);
    $balance = collect($this->getJson('/api/v1/platform/finance/accounts', $h)->json('data'))->firstWhere('id', $account)['balance_minor'];
    expect($balance)->toBe(9000);
});

it('refuses to accrue a period that has not ended', function () {
    $h = platformHeaders();
    $agreement = $this->postJson('/api/v1/platform/commissions/agreements', [
        'recipient' => 'Partner', 'type' => 'fixed', 'fixed_minor' => 500, 'starts_on' => '2026-01-01',
    ], $h)->assertCreated()->json('data.id');

    $this->postJson("/api/v1/platform/commissions/agreements/{$agreement}/accrue", ['period_from' => '2099-01-01', 'period_to' => '2099-01-31'], $h)
        ->assertUnprocessable()->assertJsonValidationErrors('period_to');
});

it('lets a viewer see equity but not change it', function () {
    $view = staffWith(['shareholders.view']);
    $this->getJson('/api/v1/platform/shareholders', $view)->assertOk();
    $this->getJson('/api/v1/platform/commissions/agreements', $view)->assertOk();
    $this->postJson('/api/v1/platform/shareholders', ['name' => 'Nope'], $view)->assertForbidden();
    $this->postJson('/api/v1/platform/commissions/agreements', ['recipient' => 'Nope', 'type' => 'fixed', 'fixed_minor' => 1, 'starts_on' => '2026-01-01'], $view)->assertForbidden();

    $none = staffWith(['finance.view'], 'finance@dineflow.test');
    $this->getJson('/api/v1/platform/shareholders', $none)->assertForbidden();
});
