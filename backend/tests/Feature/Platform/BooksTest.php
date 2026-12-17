<?php

use App\Modules\PlatformFinance\Books;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

// Reuses platformHeaders / staffWith / signupOwner / newPlan / restaurantId from the other platform tests.

function newAccount(array $h, string $name = 'Cash box', string $type = 'cash', int $opening = 0): int
{
    return test()->postJson('/api/v1/platform/finance/accounts', ['name' => $name, 'type' => $type, 'opening_balance_minor' => $opening], $h)->assertCreated()->json('data.id');
}

function expenseCategory(string $key = 'hosting'): int
{
    return (int) DB::table('finance_categories')->where('type', 'expense')->where('key', $key)->value('id');
}

function balanceOf(array $h, int $account): int
{
    $rows = test()->getJson('/api/v1/platform/finance/accounts', $h)->json('data');

    return (int) collect($rows)->firstWhere('id', $account)['balance_minor'];
}

it('ships the standard revenue and expense categories and lets staff add and switch off their own', function () {
    $h = platformHeaders();
    $all = $this->getJson('/api/v1/platform/finance/categories', $h)->assertOk()->json('data');
    $names = array_column($all, 'name');
    expect($names)->toContain('Subscriptions', 'Setup and onboarding fees', 'Hosting and infrastructure', 'AI API usage', 'SMS and WhatsApp', 'Employee salaries', 'Marketing');
    $direct = collect($all)->where('type', 'expense')->where('kind', 'direct')->pluck('name')->all();
    expect($direct)->toContain('Hosting and infrastructure', 'AI API usage', 'SMS and WhatsApp');

    $id = $this->postJson('/api/v1/platform/finance/categories', ['type' => 'expense', 'kind' => 'operating', 'name' => 'Legal fees'], $h)->assertCreated()->json('data.id');
    $this->postJson('/api/v1/platform/finance/categories', ['type' => 'expense', 'name' => 'No kind'], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/finance/categories', ['type' => 'expense', 'kind' => 'operating', 'name' => 'Legal fees'], $h)->assertUnprocessable();
    $this->patchJson("/api/v1/platform/finance/categories/$id", ['is_active' => false], $h)->assertOk()->assertJsonPath('data.active', false);
    $sub = (int) DB::table('finance_categories')->where('key', 'subscriptions')->value('id');
    $this->patchJson("/api/v1/platform/finance/categories/$sub", ['is_active' => false], $h)->assertUnprocessable();
});

it('tracks account balances from every source and keeps transfers out of revenue and expenses', function () {
    $h = platformHeaders();
    $cash = newAccount($h, 'Cash box', 'cash', 50000);
    $bank = newAccount($h, 'City Bank', 'bank');
    $this->postJson('/api/v1/platform/finance/accounts', ['name' => 'Cash box', 'type' => 'cash'], $h)->assertUnprocessable();

    $this->postJson('/api/v1/platform/finance/transfers', ['from_account_id' => $cash, 'to_account_id' => $cash, 'amount_minor' => 100], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/finance/transfers', ['from_account_id' => $cash, 'to_account_id' => $bank, 'amount_minor' => 50001], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/finance/transfers', ['from_account_id' => $cash, 'to_account_id' => $bank, 'amount_minor' => 20000, 'note' => 'Deposit'], $h)->assertCreated()
        ->assertJsonPath('data.from_balance_minor', 30000)->assertJsonPath('data.to_balance_minor', 20000);

    $accounts = $this->getJson('/api/v1/platform/finance/accounts', $h)->assertOk();
    expect($accounts->json('total_minor'))->toBe(50000); // moving money between accounts changes no total
    $finance = $this->getJson('/api/v1/platform/overview', $h)->json('data.finance');
    expect($finance['collected_total_minor'])->toBe(0)->and($finance['expenses_minor'])->toBe(0);
    $revenue = $this->getJson('/api/v1/platform/finance/revenue', $h)->assertOk()->json('data.totals');
    expect($revenue['invoiced_minor'])->toBe(0)->and($revenue['collected_minor'])->toBe(0);

    $history = $this->getJson("/api/v1/platform/finance/accounts/$bank/transactions", $h)->assertOk();
    expect($history->json('data.0.kind'))->toBe('transfer_in')->and($history->json('data.0.balance_minor'))->toBe(20000);
    $this->patchJson("/api/v1/platform/finance/accounts/$cash", ['opening_balance_minor' => 1], $h)->assertUnprocessable(); // already used
});

it('separates incurred from paid expenses and only moves cash when paid', function () {
    $h = platformHeaders();
    $bank = newAccount($h, 'City Bank', 'bank', 100000);
    $cat = expenseCategory('hosting');
    $today = now()->toDateString();

    $unpaid = $this->postJson('/api/v1/platform/finance/expenses', ['category_id' => $cat, 'description' => 'Server Dec', 'vendor' => 'Hetzner', 'amount_minor' => 30000, 'incurred_on' => $today], $h)->assertCreated()
        ->assertJsonPath('data.status', 'unpaid')->json('data.id');
    expect(balanceOf($h, $bank))->toBe(100000); // a payable is not cash out
    $list = $this->getJson('/api/v1/platform/finance/expenses', $h)->assertOk()->json('totals');
    expect($list)->toBe(['incurred_minor' => 30000, 'paid_minor' => 0, 'unpaid_minor' => 30000]);

    $this->postJson('/api/v1/platform/finance/expenses', ['category_id' => $cat, 'description' => 'No account', 'amount_minor' => 100, 'incurred_on' => $today, 'status' => 'paid'], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/finance/expenses', ['category_id' => 9999, 'description' => 'Bad', 'amount_minor' => 100, 'incurred_on' => $today], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/finance/expenses', ['category_id' => $cat, 'description' => 'Future', 'amount_minor' => 100, 'incurred_on' => now()->addDay()->toDateString()], $h)->assertUnprocessable();

    $this->patchJson("/api/v1/platform/finance/expenses/$unpaid", ['category_id' => $cat, 'description' => 'Server Dec (final)', 'amount_minor' => 32000, 'incurred_on' => $today], $h)->assertOk()->assertJsonPath('data.amount_minor', 32000);
    $this->postJson("/api/v1/platform/finance/expenses/$unpaid/pay", ['account_id' => $bank, 'reference' => 'TRX9'], $h)->assertOk()->assertJsonPath('data.status', 'paid');
    expect(balanceOf($h, $bank))->toBe(68000);
    $this->patchJson("/api/v1/platform/finance/expenses/$unpaid", ['category_id' => $cat, 'description' => 'x', 'amount_minor' => 1, 'incurred_on' => $today], $h)->assertUnprocessable();
    $this->postJson("/api/v1/platform/finance/expenses/$unpaid/pay", ['account_id' => $bank], $h)->assertUnprocessable();
    expect($this->getJson('/api/v1/platform/overview', $h)->json('data.finance.expenses_minor'))->toBe(32000);

    $this->postJson("/api/v1/platform/finance/expenses/$unpaid/void", ['reason' => 'Entered twice'], $h)->assertOk()->assertJsonPath('data.status', 'void');
    expect(balanceOf($h, $bank))->toBe(100000)->and($this->getJson('/api/v1/platform/overview', $h)->json('data.finance.expenses_minor'))->toBe(0);

    $this->postJson('/api/v1/platform/finance/expenses', ['category_id' => $cat, 'description' => 'Paid now', 'amount_minor' => 5000, 'incurred_on' => $today, 'status' => 'paid', 'account_id' => $bank], $h)->assertCreated()->assertJsonPath('data.status', 'paid');
    expect(balanceOf($h, $bank))->toBe(95000);
});

it('stores expense attachments privately and only lets finance staff open them', function () {
    Storage::fake('local');
    $h = platformHeaders();
    $res = $this->post('/api/v1/platform/finance/expenses', [
        'category_id' => expenseCategory('software'), 'description' => 'Domain renewal', 'amount_minor' => 1500, 'incurred_on' => now()->toDateString(),
        'attachment' => UploadedFile::fake()->create('receipt.pdf', 120, 'application/pdf'),
    ], $h + ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.has_attachment', true)->assertJsonPath('data.attachment_name', 'receipt.pdf');
    $id = $res->json('data.id');
    $this->get("/api/v1/platform/finance/expenses/$id/attachment", $h)->assertOk();
    $this->post('/api/v1/platform/finance/expenses', ['category_id' => expenseCategory('software'), 'description' => 'Bad', 'amount_minor' => 1, 'incurred_on' => now()->toDateString(),
        'attachment' => UploadedFile::fake()->create('virus.exe', 10, 'application/x-msdownload')], $h + ['Accept' => 'application/json'])->assertUnprocessable();
    $viewer = staffWith(['overview.view'], 'nofinance@dineflow.test');
    $this->get("/api/v1/platform/finance/expenses/$id/attachment", $viewer)->assertForbidden();
    $this->get("/api/v1/platform/finance/expenses/$id/attachment", [])->assertUnauthorized();
});

it('records other income, refuses typed-in subscription revenue and counts invoiced and collected separately', function () {
    $h = platformHeaders();
    $bank = newAccount($h, 'City Bank', 'bank');
    $subscriptions = (int) DB::table('finance_categories')->where('key', 'subscriptions')->value('id');
    $other = (int) DB::table('finance_categories')->where('type', 'revenue')->where('key', 'other')->value('id');
    $today = now()->toDateString();
    $this->postJson('/api/v1/platform/finance/incomes', ['category_id' => $subscriptions, 'account_id' => $bank, 'description' => 'x', 'amount_minor' => 100, 'received_on' => $today], $h)->assertUnprocessable();
    $this->postJson('/api/v1/platform/finance/incomes', ['category_id' => expenseCategory(), 'account_id' => $bank, 'description' => 'x', 'amount_minor' => 100, 'received_on' => $today], $h)->assertUnprocessable();
    $income = $this->postJson('/api/v1/platform/finance/incomes', ['category_id' => $other, 'account_id' => $bank, 'description' => 'Consulting', 'amount_minor' => 40000, 'received_on' => $today], $h)->assertCreated()->json('data.id');
    expect(balanceOf($h, $bank))->toBe(40000);

    $plan = newPlan($h);
    $rid = restaurantId('Alpha Grill');
    $this->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $plan, 'interval' => 'month'], $h)->assertCreated();
    $inv = (string) DB::table('platform_invoices')->value('public_id');
    $this->postJson("/api/v1/platform/invoices/$inv/payments", ['amount_minor' => 100000, 'method' => 'bank'], $h)->assertUnprocessable(); // accounts exist: one must be chosen
    $this->postJson("/api/v1/platform/invoices/$inv/payments", ['amount_minor' => 60000, 'method' => 'bank', 'account_id' => $bank], $h)->assertCreated();
    expect(balanceOf($h, $bank))->toBe(100000);

    $rev = $this->getJson('/api/v1/platform/finance/revenue', $h)->assertOk()->json('data');
    $subs = collect($rev['categories'])->firstWhere('category', 'Subscriptions');
    $oth = collect($rev['categories'])->firstWhere('category', 'Other income');
    expect($subs['invoiced_minor'])->toBe(100000)->and($subs['collected_minor'])->toBe(60000) // billed is not the same as collected
        ->and($oth['collected_minor'])->toBe(40000)->and($rev['totals']['invoiced_minor'])->toBe(100000);

    $pay = (string) DB::table('platform_payments')->value('public_id');
    $this->postJson("/api/v1/platform/payments/$pay/refunds", ['amount_minor' => 10000, 'reason' => 'Credit'], $h)->assertCreated();
    expect(balanceOf($h, $bank))->toBe(90000);
    $this->postJson("/api/v1/platform/finance/incomes/$income/void", ['reason' => 'Wrong'], $h)->assertOk();
    expect(balanceOf($h, $bank))->toBe(50000);
    $history = $this->getJson("/api/v1/platform/finance/accounts/$bank/transactions", $h)->json('data');
    expect(collect($history)->pluck('kind')->all())->toContain('payment', 'refund');
});

it('creates recurring expense entries once per due date', function () {
    $h = platformHeaders();
    $cat = expenseCategory('hosting');
    $start = CarbonImmutable::now(config('dineflow.platform_timezone'))->startOfDay()->subMonths(2)->toDateString();
    $this->postJson('/api/v1/platform/finance/recurring', ['category_id' => $cat, 'description' => 'Hosting', 'amount_minor' => 20000, 'interval' => 'month', 'next_due_on' => $start], $h)->assertCreated();
    $books = new Books;
    expect($books->generateRecurring())->toBe(3); // two months ago, last month and today
    expect($books->generateRecurring())->toBe(0);
    expect(DB::table('platform_expenses')->where('status', 'unpaid')->count())->toBe(3);
    $this->getJson('/api/v1/platform/finance/recurring', $h)->assertOk()->assertJsonPath('data.0.active', true);
    $id = DB::table('platform_recurring_expenses')->value('id');
    $this->patchJson("/api/v1/platform/finance/recurring/$id", ['is_active' => false], $h)->assertOk();
    DB::table('platform_recurring_expenses')->update(['next_due_on' => $start]);
    expect($books->generateRecurring())->toBe(0); // switched off
});

it('keeps the books behind finance permissions and out of restaurant hands', function () {
    $h = platformHeaders();
    $viewer = staffWith(['finance.view']);
    $this->getJson('/api/v1/platform/finance/accounts', $viewer)->assertOk();
    $this->getJson('/api/v1/platform/finance/expenses', $viewer)->assertOk();
    $this->postJson('/api/v1/platform/finance/accounts', ['name' => 'X', 'type' => 'cash'], $viewer)->assertForbidden();
    $this->postJson('/api/v1/platform/finance/expenses', ['category_id' => expenseCategory(), 'description' => 'x', 'amount_minor' => 1, 'incurred_on' => now()->toDateString()], $viewer)->assertForbidden();
    $other = staffWith(['overview.view'], 'o@dineflow.test');
    $this->getJson('/api/v1/platform/finance/accounts', $other)->assertForbidden();
    $owner = signupOwner('Gamma Grill');
    $this->getJson('/api/v1/platform/finance/accounts', $owner)->assertForbidden();
    $this->getJson('/api/v1/platform/finance/expenses', $owner)->assertForbidden();
    // Whoever records payments can pick an account by name without seeing balances.
    newAccount($h, 'Cash box');
    $cashier = staffWith(['payments.view', 'payments.record'], 'cashier@dineflow.test');
    $this->getJson('/api/v1/platform/payment-accounts', $cashier)->assertOk()->assertJsonPath('data.0.name', 'Cash box')->assertJsonMissingPath('data.0.balance_minor');
    $this->getJson('/api/v1/platform/finance/accounts', $cashier)->assertForbidden();
});
