<?php

namespace Database\Seeders;

use App\Models\User;
use App\Modules\Platform\Models\PlatformRole;
use App\Modules\PlatformFinance\Ownership;
use App\Modules\PlatformFinance\Recognition;
use App\Modules\Tenancy\Models\Tenant;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Seeder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Stage 3 of the demo data: DineFlow's own books for the Platform Admin. Plans and subscriptions for the demo restaurants,
 * their invoices and payments (including a refund and mock test payments), expenses, other income, transfers, shareholders,
 * distributions, commissions, support tickets, subscription requests, notifications, AI usage and staff logins.
 *
 * Everything is tagged `demo` (created_by), named "Demo …", or linked to a demo restaurant, so `dineflow:demo:remove` can take it
 * all out again without touching real records. Idempotent: it does nothing once the demo subscriptions exist.
 * Development data only; refuses to run in production.
 */
class DemoPlatformSeeder extends Seeder
{
    public const TAG = 'demo';

    /** Demo accounts for the Platform Admin share one password. */
    public const PASSWORD = 'DemoPass-2026!';

    private const PLANS = [
        'demo-starter' => ['Starter', 'For a single restaurant getting started.', 150000, 1500000, ['staff_accounts' => 4, 'tables' => 6, 'menu_items' => 60, 'orders_per_month' => 800, 'ai_requests_per_month' => 500, 'sms_per_month' => 0], []],
        'demo-growth' => ['Growth', 'For busy restaurants that want the AI waiter and coupons.', 350000, 3500000, ['staff_accounts' => 10, 'tables' => 20, 'menu_items' => 200, 'orders_per_month' => 3000, 'ai_requests_per_month' => 3000, 'sms_per_month' => 500], ['ai_waiter', 'coupons', 'reports']],
        'demo-pro' => ['Pro', 'Everything, with no limits on tables or menu items.', 750000, 7500000, ['staff_accounts' => null, 'tables' => null, 'menu_items' => null, 'orders_per_month' => null, 'ai_requests_per_month' => null, 'sms_per_month' => 2000], ['ai_waiter', 'coupons', 'follow_up', 'reports', 'custom_theme']],
    ];

    private const STAFF_ROLES = [
        'Demo finance' => ['overview.view', 'restaurants.view', 'plans.view', 'payments.view', 'payments.record', 'payments.refund', 'finance.view', 'finance.manage', 'reports.view', 'shareholders.view', 'usage.view'],
        'Demo support' => ['overview.view', 'restaurants.view', 'messaging.view', 'messaging.send', 'support.view', 'support.manage', 'requests.view', 'requests.manage'],
    ];

    /** Restaurant index in DemoSeeder order => scenario for its subscription. */
    private const SCENARIOS = [0 => 'canceled', 1 => 'past_due', 2 => 'trialing', 3 => 'expired', 5 => 'yearly', 4 => 'discounted'];

    private int $invoiceSeq = 0;

    private int $paymentSeq = 0;

    private string $now;

    /** @var array<string, int> */
    private array $accounts = [];

    /** @var array<string, int> */
    private array $categories = [];

    /** @var list<array{id: int, tenant_id: int, total_minor: int, period_start: string, period_end: string, cut_at: ?string}> */
    private array $recognisable = [];

    public function run(): void
    {
        if (app()->isProduction() || config('app.env') === 'production') {
            throw new \RuntimeException('DemoPlatformSeeder refuses to run in production.');
        }
        if (DB::table('platform_plans')->where('code', 'like', 'demo-%')->exists()) {
            $this->messages(); // added after the first release of the demo data

            return;
        }

        $this->now = CarbonImmutable::now('UTC')->format('Y-m-d H:i:s');
        $tenants = Tenant::query()->where('slug', 'like', 'demo-%')->orderBy('id')->get()->values();
        if ($tenants->isEmpty()) {
            throw new \RuntimeException('Run DemoSeeder first: there are no demo restaurants.');
        }

        DB::transaction(function () use ($tenants) {
            $staff = $this->staff();
            $this->accounts = $this->accounts();
            $this->categories = DB::table('finance_categories')->pluck('id', 'key')->map(fn ($id) => (int) $id)->all();
            $plans = $this->plans();
            $this->subscriptions($tenants, $plans);
            $this->books();
            $this->equity();
            $this->support($tenants, $staff);
            $this->requests($tenants, $plans);
            $this->usage($tenants);
            $this->audit($tenants);
            $this->messages();
        });
    }

    /** @return array<string, int> platform staff user ids by role */
    private function staff(): array
    {
        $roles = [];
        foreach (self::STAFF_ROLES as $name => $permissions) {
            $roles[$name] = DB::table('platform_roles')->where('name', $name)->value('id')
                ?? DB::table('platform_roles')->insertGetId(['name' => $name, 'description' => 'Demo staff role', 'permissions' => json_encode($permissions),
                    'is_system' => false, 'created_at' => $this->now, 'updated_at' => $this->now]);
        }

        $users = [
            'superadmin' => ['Demo Super Admin', PlatformRole::superAdmin()->id],
            'finance' => ['Demo Finance', $roles['Demo finance']],
            'support' => ['Demo Support', $roles['Demo support']],
        ];
        $ids = [];
        foreach ($users as $key => [$name, $roleId]) {
            $email = $key.'@platform.demo.dineflow.test';
            $existing = User::withoutGlobalScopes()->where('email', $email)->value('id');
            $ids[$key] = $existing ?? DB::table('users')->insertGetId(['name' => $name, 'email' => $email, 'password' => Hash::make(self::PASSWORD),
                'tenant_id' => null, 'role' => 'platform_admin', 'platform_role_id' => $roleId, 'created_at' => $this->now, 'updated_at' => $this->now]);
        }

        return $ids;
    }

    /** @return array<string, int> */
    private function accounts(): array
    {
        $out = [];
        foreach ([['Demo cash drawer', 'cash', 0], ['Demo bKash', 'mfs', 0], ['Demo bank', 'bank', 5000000]] as [$name, $type, $opening]) {
            $out[$name] = DB::table('platform_accounts')->where('name', $name)->value('id')
                ?? DB::table('platform_accounts')->insertGetId(['name' => $name, 'type' => $type, 'currency' => 'BDT', 'opening_balance_minor' => $opening,
                    'is_active' => true, 'created_at' => $this->now, 'updated_at' => $this->now]);
        }

        return $out;
    }

    /** @return array<string, int> plan code => id */
    private function plans(): array
    {
        $ids = [];
        $sort = 0;
        foreach (self::PLANS as $code => [$name, $description, $month, $year, $limits, $features]) {
            $id = DB::table('platform_plans')->insertGetId(['code' => $code, 'name' => $name, 'description' => $description,
                'features' => json_encode($features), 'is_active' => true, 'sort' => ++$sort, 'created_at' => $this->now, 'updated_at' => $this->now]);
            DB::table('platform_plan_prices')->insert([['plan_id' => $id, 'interval' => 'month', 'amount_minor' => $month], ['plan_id' => $id, 'interval' => 'year', 'amount_minor' => $year]]);
            $rows = [];
            foreach ($limits as $key => $value) {
                $rows[] = ['plan_id' => $id, 'key' => $key, 'value' => $value];
            }
            DB::table('platform_plan_limits')->insert($rows);
            $ids[$code] = $id;
        }

        return $ids;
    }

    /**
     * @param  Collection<int, Tenant>  $tenants
     * @param  array<string, int>  $plans
     */
    private function subscriptions(Collection $tenants, array $plans): void
    {
        $codes = array_keys(self::PLANS);
        $now = CarbonImmutable::parse($this->now);

        foreach ($tenants as $index => $tenant) {
            $code = $codes[intdiv($index, 5) % 3];
            [$planName, , $month, $year] = self::PLANS[$code];
            $scenario = self::SCENARIOS[$index] ?? 'active';
            $interval = $scenario === 'yearly' ? 'year' : 'month';
            $price = $interval === 'year' ? $year : $month;
            $discount = $scenario === 'discounted' ? 10 : 0;
            $list = $price;
            $price = (int) round($list * (100 - $discount) / 100);
            $months = [0 => 6, 1 => 3, 2 => 0, 3 => 7, 4 => 5, 5 => 8][$index % 6] ?? 2;
            $start = $now->subMonths($scenario === 'trialing' ? 0 : $months)->startOfDay();

            $subStatus = match ($scenario) {
                'canceled' => 'canceled', 'past_due' => 'past_due', 'trialing' => 'trialing', 'expired' => 'expired', default => 'active',
            };
            $canceledAt = $scenario === 'canceled' ? $now->subDays(40) : null;
            $trialEnds = $scenario === 'trialing' ? $now->addDays(9) : null;
            $periodLength = $interval === 'year' ? 12 : 1;
            $periods = [];
            $p = $start;
            while (true) {
                $e = $p->addMonths($periodLength);
                if ($scenario === 'expired' && $e->greaterThan($now)) {
                    break;
                }
                $periods[] = [$p, $e];
                if ($e->greaterThan($now)) {
                    break;
                }
                $p = $e;
            }
            $current = end($periods);
            $currentEnd = $current[1];
            if ($scenario === 'canceled') {
                $kept = [];
                foreach ($periods as $period) {
                    if ($period[0]->lessThan($canceledAt)) {
                        $kept[] = $period;
                    }
                }
                $periods = $kept;
                $currentEnd = $canceledAt;
            }

            $subId = DB::table('platform_subscriptions')->insertGetId([
                'tenant_id' => $tenant->id, 'plan_id' => $plans[$code], 'plan_name' => $planName, 'interval' => $interval, 'currency' => 'BDT',
                'list_price_minor' => $list, 'discount_percent' => $discount, 'custom_price_minor' => $discount ? $price : null, 'price_minor' => $price,
                'status' => $subStatus, 'started_at' => $start->format('Y-m-d H:i:s'), 'trial_ends_at' => $trialEnds?->format('Y-m-d H:i:s'),
                'current_period_start' => $current[0]->format('Y-m-d H:i:s'), 'current_period_end' => $currentEnd->format('Y-m-d H:i:s'),
                'cancel_at_period_end' => false, 'canceled_at' => $canceledAt?->format('Y-m-d H:i:s'),
                'cancel_reason' => $canceledAt ? 'Closing this branch' : null,
                'created_at' => $start->format('Y-m-d H:i:s'), 'updated_at' => $this->now,
            ]);
            DB::table('platform_subscription_events')->insert(['subscription_id' => $subId, 'tenant_id' => $tenant->id, 'type' => 'created',
                'detail' => json_encode(['plan' => $planName, 'interval' => $interval]), 'actor' => 'Demo Super Admin', 'created_at' => $start->format('Y-m-d H:i:s')]);
            if ($canceledAt) {
                DB::table('platform_subscription_events')->insert(['subscription_id' => $subId, 'tenant_id' => $tenant->id, 'type' => 'canceled',
                    'detail' => json_encode(['reason' => 'Closing this branch']), 'actor' => 'Demo Super Admin', 'created_at' => $canceledAt->format('Y-m-d H:i:s')]);
            }

            foreach ($scenario === 'trialing' ? [] : $periods as $i => [$pStart, $pEnd]) {
                $isLast = $i === array_key_last($periods);
                $overdue = $scenario === 'past_due' && $isLast;
                $open = $overdue || ($isLast && $pEnd->greaterThan($now) && $scenario !== 'canceled' && $scenario !== 'yearly');
                $issued = $pStart;
                $paid = ! $open;
                if ($overdue) {
                    $issued = $now->subDays(20);
                }
                $this->invoice($tenant, $subId, $planName.' '.($interval === 'year' ? 'yearly' : 'monthly').' plan', $price, $issued, $pStart, $pEnd,
                    $paid ? $pStart->addDays(mt_rand(0, 4)) : null, $canceledAt && $canceledAt->lessThan($pEnd) ? $canceledAt->format('Y-m-d') : null);
            }
        }
    }

    private function invoice(Tenant $tenant, ?int $subId, string $label, int $amount, CarbonInterface $issued, CarbonInterface $pStart, CarbonInterface $pEnd, ?CarbonInterface $paidAt, ?string $cutAt, string $kind = 'subscription', ?string $status = null): int
    {
        $this->invoiceSeq++;
        $number = sprintf('DEMO-INV-%04d', $this->invoiceSeq);
        $status ??= $paidAt ? 'paid' : 'open';
        $id = DB::table('platform_invoices')->insertGetId([
            'public_id' => (string) Str::ulid(), 'number' => $number, 'tenant_id' => $tenant->id, 'subscription_id' => $subId, 'kind' => $kind,
            'status' => $status, 'currency' => 'BDT', 'subtotal_minor' => $amount, 'discount_minor' => 0, 'tax_minor' => 0, 'total_minor' => $amount,
            'lines' => json_encode([['description' => $label, 'quantity' => 1, 'amount_minor' => $amount]]),
            'customer' => json_encode(['name' => $tenant->name, 'branch' => $tenant->settings['branch'] ?? null]),
            'period_start' => $pStart->format('Y-m-d H:i:s'), 'period_end' => $pEnd->format('Y-m-d H:i:s'),
            'issued_at' => $this->at($issued), 'due_at' => $this->at($issued->addDays(7)),
            'paid_at' => $paidAt ? $this->at($paidAt) : null, 'created_by' => self::TAG,
            'created_at' => $this->at($issued), 'updated_at' => $this->at($issued),
        ]);

        if ($subId !== null) {
            $this->recognisable[] = ['id' => $id, 'tenant_id' => $tenant->id, 'total_minor' => $amount,
                'period_start' => $pStart->format('Y-m-d'), 'period_end' => $pEnd->format('Y-m-d'), 'cut_at' => $cutAt];
        }

        if ($status === 'paid') {
            $this->payment($id, $tenant, $amount, $paidAt ?? $issued);
        }

        return $id;
    }

    private function payment(int $invoiceId, Tenant $tenant, int $amount, CarbonInterface $when): void
    {
        $this->paymentSeq++;
        $method = ['bank', 'mfs', 'cash', 'bank', 'mfs', 'gateway'][$this->paymentSeq % 6];
        $isTest = $method === 'gateway';
        $account = match ($method) {
            'bank' => $this->accounts['Demo bank'], 'mfs' => $this->accounts['Demo bKash'], 'cash' => $this->accounts['Demo cash drawer'], default => null,
        };
        $paymentId = DB::table('platform_payments')->insertGetId([
            'public_id' => (string) Str::ulid(), 'invoice_id' => $invoiceId, 'tenant_id' => $tenant->id, 'account_id' => $account,
            'amount_minor' => $amount, 'currency' => 'BDT', 'method' => $method, 'reference' => sprintf('DEMO-PAY-%05d', $this->paymentSeq),
            'received_at' => $this->at($when), 'recorded_by' => $isTest ? 'Mock gateway' : 'Demo Finance', 'created_at' => $this->at($when),
            'is_test' => $isTest,
        ]);

        // One real payment in every batch is partly refunded, to show the refund trail.
        if ($this->paymentSeq % 17 === 0 && ! $isTest) {
            DB::table('platform_refunds')->insert(['payment_id' => $paymentId, 'invoice_id' => $invoiceId, 'account_id' => $account,
                'amount_minor' => intdiv($amount, 4), 'reason' => 'Part of a month refunded after a billing error', 'refunded_at' => $this->at($when->addDays(3)),
                'recorded_by' => 'Demo Finance', 'created_at' => $this->at($when->addDays(3))]);
        }

        if ($isTest) {
            DB::table('platform_payment_attempts')->insert(['public_id' => (string) Str::ulid(), 'invoice_id' => $invoiceId, 'tenant_id' => $tenant->id,
                'provider' => 'mock', 'is_test' => true, 'amount_minor' => $amount, 'currency' => 'BDT', 'status' => 'paid',
                'reference' => 'DEMO-ATT-'.$this->paymentSeq, 'gateway_state' => 'paid', 'payment_id' => $paymentId, 'created_by' => self::TAG,
                'created_at' => $this->at($when), 'updated_at' => $this->at($when)]);
        }
    }

    private function books(): void
    {
        $now = CarbonImmutable::parse($this->now);
        $tag = self::TAG;

        // Other income (not invoices).
        DB::table('platform_incomes')->insert([
            ['category_id' => $this->categories['setup'], 'account_id' => $this->accounts['Demo bank'], 'description' => 'Onboarding set-up, Star Kabab House',
                'amount_minor' => 500000, 'currency' => 'BDT', 'received_on' => $now->subMonths(4)->toDateString(), 'status' => 'posted', 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now],
            ['category_id' => $this->categories['other'], 'account_id' => $this->accounts['Demo bKash'], 'description' => 'Staff training session, paid by Nawab Bhoj',
                'amount_minor' => 300000, 'currency' => 'BDT', 'received_on' => $now->subMonths(2)->toDateString(), 'status' => 'posted', 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now],
        ]);

        // Transfers between the company's own accounts.
        DB::table('platform_transfers')->insert([
            ['from_account_id' => $this->accounts['Demo bank'], 'to_account_id' => $this->accounts['Demo bKash'], 'amount_minor' => 200000, 'currency' => 'BDT',
                'transferred_on' => $now->subDays(10)->toDateString(), 'note' => 'Top-up for SMS credits', 'created_by' => $tag, 'created_at' => $this->now],
            ['from_account_id' => $this->accounts['Demo cash drawer'], 'to_account_id' => $this->accounts['Demo bank'], 'amount_minor' => 300000, 'currency' => 'BDT',
                'transferred_on' => $now->subDays(4)->toDateString(), 'note' => 'Cash deposit', 'created_by' => $tag, 'created_at' => $this->now],
        ]);

        // Recurring costs, one expense per month. The current month's salaries are still unpaid.
        $recurring = [
            ['hosting', 'Hosting: VPS and backups', 'Demo VPS provider', 1850000, 'month'],
            ['software', 'Software, domains and tools', 'Demo SaaS vendors', 420000, 'month'],
            ['salaries', 'Operating staff salaries', 'Payroll', 12000000, 'month'],
        ];
        foreach ($recurring as [$key, $description, $vendor, $amount]) {
            $recId = DB::table('platform_recurring_expenses')->insertGetId(['category_id' => $this->categories[$key], 'account_id' => $this->accounts['Demo bank'],
                'vendor' => $vendor, 'description' => $description, 'amount_minor' => $amount, 'interval' => 'month',
                'next_due_on' => $now->startOfMonth()->addMonth()->toDateString(), 'is_active' => true, 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now]);
            for ($m = 5; $m >= 0; $m--) {
                $incurred = $now->startOfMonth()->subMonths($m);
                $current = $m === 0;
                $unpaid = $current && $key === 'salaries';
                $this->expense($key, $description, $vendor, $amount, $incurred, $unpaid ? null : $incurred->addDays(3), $unpaid ? null : $this->accounts['Demo bank'], $recId);
            }
        }

        // One-off costs, including AI and SMS bills for the usage page and an unpaid legal bill.
        for ($m = 5; $m >= 0; $m--) {
            $incurred = $now->startOfMonth()->subMonths($m)->addDays(12);
            $this->expense('ai', 'AI API bill (Gemini and Groq)', 'Google and Groq', mt_rand(250000, 340000), $incurred, $incurred->addDays(2), $this->accounts['Demo bank']);
            $this->expense('messaging', 'SMS credits', 'SMS provider (demo)', mt_rand(120000, 180000), $incurred->addDays(1), $incurred->addDays(1), $this->accounts['Demo bKash']);
        }
        $this->expense('marketing', 'Eid campaign on Facebook and Instagram', 'Demo ads agency', 1500000, $now->startOfMonth()->subMonths(2)->addDays(5), $now->startOfMonth()->subMonths(2)->addDays(9), $this->accounts['Demo bank']);
        $this->expense('office', 'Printer ink, paper and receipt rolls', 'Demo stationery', 250000, $now->subDays(15), $now->subDays(15), $this->accounts['Demo cash drawer']);
        $this->expense('other', 'Legal review of the terms of service', 'Demo law firm', 800000, $now->subDays(6), null, null);
    }

    private function expense(string $key, string $description, ?string $vendor, int $amount, CarbonInterface $incurred, ?CarbonInterface $paidOn, ?int $account, ?int $recurringId = null): void
    {
        $now = CarbonImmutable::parse($this->now);
        $paidOn = $paidOn && $paidOn->greaterThan($now) ? $now : $paidOn;
        DB::table('platform_expenses')->insert([
            'category_id' => $this->categories[$key], 'account_id' => $paidOn ? $account : null, 'recurring_id' => $recurringId, 'vendor' => $vendor,
            'description' => $description, 'amount_minor' => $amount, 'currency' => 'BDT', 'incurred_on' => $incurred->toDateString(),
            'status' => $paidOn ? 'paid' : 'unpaid', 'paid_on' => $paidOn?->toDateString(), 'reference' => $paidOn ? 'DEMO-EXP-'.Str::random(6) : null,
            'created_by' => self::TAG, 'created_at' => $this->now, 'updated_at' => $this->now,
        ]);
    }

    private function equity(): void
    {
        $now = CarbonImmutable::parse($this->now);
        $tag = self::TAG;

        $holders = [];
        foreach ([['Demo Founder', 'founder@demo.dineflow.test'], ['Demo Angel Investor', 'angel@demo.dineflow.test'], ['Demo Partner', 'partner@demo.dineflow.test']] as [$name, $email]) {
            $holders[$name] = DB::table('platform_shareholders')->insertGetId(['name' => $name, 'email' => $email, 'is_active' => true, 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now]);
        }

        $angel = DB::table('platform_investments')->insertGetId(['shareholder_id' => $holders['Demo Angel Investor'], 'account_id' => $this->accounts['Demo bank'],
            'amount_minor' => 1000000, 'currency' => 'BDT', 'invested_on' => $now->subMonths(4)->toDateString(), 'note' => 'Seed round', 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now]);
        $partner = DB::table('platform_investments')->insertGetId(['shareholder_id' => $holders['Demo Partner'], 'account_id' => $this->accounts['Demo bKash'],
            'amount_minor' => 500000, 'currency' => 'BDT', 'invested_on' => $now->subMonths(2)->toDateString(), 'note' => 'Bridge round', 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now]);

        $share = fn (int $holder, string $type, int $shares, string $on, ?int $counterparty = null, ?int $investment = null) => [
            'shareholder_id' => $holder, 'type' => $type, 'shares' => $shares, 'counterparty_id' => $counterparty, 'investment_id' => $investment,
            'transacted_on' => $on, 'note' => null, 'created_by' => $tag, 'created_at' => $this->now,
        ];
        $founder = $holders['Demo Founder'];
        $angelId = $holders['Demo Angel Investor'];
        $partnerId = $holders['Demo Partner'];
        DB::table('platform_share_transactions')->insert([
            $share($founder, 'issue', 7000, $now->subMonths(6)->toDateString()),
            $share($angelId, 'issue', 2000, $now->subMonths(4)->toDateString(), null, $angel),
            $share($partnerId, 'issue', 1000, $now->subMonths(2)->toDateString(), null, $partner),
            $share($founder, 'transfer_out', 200, $now->subMonth()->toDateString(), $partnerId),
            $share($partnerId, 'transfer_in', 200, $now->subMonth()->toDateString(), $founder),
        ]);

        // A paid distribution for last quarter, split by holdings on the record date; and a declared one still waiting to be paid.
        $holdings = Ownership::holdingsOn($now->subMonths(3)->toDateString());
        $paidAmount = 1000000;
        $distId = DB::table('platform_distributions')->insertGetId(['period_from' => $now->startOfMonth()->subMonths(5)->toDateString(),
            'period_to' => $now->startOfMonth()->subMonths(3)->endOfMonth()->toDateString(), 'record_date' => $now->startOfMonth()->subMonths(3)->endOfMonth()->toDateString(),
            'amount_minor' => $paidAmount, 'currency' => 'BDT', 'status' => 'paid', 'account_id' => $this->accounts['Demo bank'],
            'paid_on' => $now->subMonths(2)->toDateString(), 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now]);
        $payouts = [];
        foreach (Ownership::split($paidAmount, $holdings) as $holderId => $amount) {
            $payouts[] = ['distribution_id' => $distId, 'shareholder_id' => $holderId, 'shares' => $holdings[$holderId], 'amount_minor' => $amount];
        }
        DB::table('platform_distribution_payouts')->insert($payouts);

        $declaredHoldings = Ownership::holdingsOn($now->toDateString());
        $declaredId = DB::table('platform_distributions')->insertGetId(['period_from' => $now->startOfMonth()->subMonth()->toDateString(),
            'period_to' => $now->startOfMonth()->subMonth()->endOfMonth()->toDateString(), 'record_date' => $now->toDateString(), 'amount_minor' => 500000, 'currency' => 'BDT',
            'status' => 'declared', 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now]);
        $declared = [];
        foreach (Ownership::split(500000, $declaredHoldings) as $holderId => $amount) {
            $declared[] = ['distribution_id' => $declaredId, 'shareholder_id' => $holderId, 'shares' => $declaredHoldings[$holderId], 'amount_minor' => $amount];
        }
        DB::table('platform_distribution_payouts')->insert($declared);

        // Commissions: a referral partner on revenue, and a fixed monthly fee for an onboarding agent.
        $percent = DB::table('platform_commission_agreements')->insertGetId(['recipient' => 'Demo referral partner (Dhaka Food Network)', 'type' => 'percent',
            'basis' => 'revenue', 'rate_bp' => 1000, 'fixed_minor' => null, 'starts_on' => $now->startOfMonth()->subMonths(6)->toDateString(), 'ends_on' => null,
            'is_active' => true, 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now]);
        $fixed = DB::table('platform_commission_agreements')->insertGetId(['recipient' => 'Demo onboarding agent', 'type' => 'fixed', 'basis' => null,
            'rate_bp' => null, 'fixed_minor' => 500000, 'starts_on' => $now->startOfMonth()->subMonths(6)->toDateString(), 'ends_on' => null,
            'is_active' => true, 'created_by' => $tag, 'created_at' => $this->now, 'updated_at' => $this->now]);

        $entries = [];
        for ($m = 5; $m >= 1; $m--) {
            $from = $now->startOfMonth()->subMonths($m);
            $to = $from->endOfMonth();
            $earned = Recognition::byMonth($this->recognisable, $from->toDateString(), $to->toDateString())[$from->format('Y-m')] ?? 0;
            $paid = $m > 1;
            $entries[] = ['agreement_id' => $percent, 'period_from' => $from->toDateString(), 'period_to' => $to->toDateString(), 'basis_minor' => $earned,
                'amount_minor' => intdiv($earned * 1000, 10000), 'status' => $paid ? 'paid' : 'earned', 'paid_on' => $paid ? $to->addDays(5)->toDateString() : null,
                'account_id' => $paid ? $this->accounts['Demo bKash'] : null, 'created_by' => $tag];
            $entries[] = ['agreement_id' => $fixed, 'period_from' => $from->toDateString(), 'period_to' => $to->toDateString(), 'basis_minor' => null,
                'amount_minor' => 500000, 'status' => $paid ? 'paid' : 'earned', 'paid_on' => $paid ? $to->addDays(5)->toDateString() : null,
                'account_id' => $paid ? $this->accounts['Demo bank'] : null, 'created_by' => $tag];
        }
        DB::table('platform_commission_entries')->insert($entries);
    }

    /**
     * @param  Collection<int, Tenant>  $tenants
     * @param  array<string, int>  $staff
     */
    private function support(Collection $tenants, array $staff): void
    {
        $now = CarbonImmutable::parse($this->now);
        $owner = fn (Tenant $t) => DB::table('users')->where('tenant_id', $t->id)->where('role', 'owner')->value('name') ?? 'Owner';
        $tickets = [
            [0, 'technical', 'Kitchen printer is not printing tickets', 'in_progress', 'high', 'Since this morning the kitchen printer does not print new tickets. Restarting did not help.', 'We are checking the print bridge now. Can you tell us which printer model you use?'],
            [3, 'billing', 'Invoice shows the wrong period', 'waiting_restaurant', 'normal', 'Our invoice says the plan started last month. It started last week.', 'Thanks. The start date was copied from the first trial day. We are correcting it and will send the new invoice.'],
            [5, 'feature', 'Can we set a happy hour discount?', 'open', 'low', 'We run a 5 to 7 pm drinks offer. Is a timed discount possible?', null],
            [7, 'account', 'Password reset email did not arrive', 'resolved', 'normal', 'The reset email never reached the owner. Checked the spam folder.', 'Sent a new link to the owner address and confirmed the mail server accepted it.'],
            [9, 'other', 'Thanks for the quick help with the menu import', 'closed', 'low', 'The import worked perfectly. Thank you.', null],
        ];
        foreach ($tickets as $i => [$index, $category, $subject, $status, $priority, $ask, $reply]) {
            $t = $tenants[$index];
            $created = $now->subDays(12 - $i * 2)->setTime(10, 30);
            $closedAt = $status === 'closed' ? $created->addDays(3) : null;
            $ticketId = DB::table('support_tickets')->insertGetId(['public_id' => (string) Str::ulid(), 'number' => sprintf('DEMO-T-%05d', $i + 1), 'tenant_id' => $t->id,
                'created_by' => DB::table('users')->where('tenant_id', $t->id)->where('role', 'owner')->value('id'), 'category' => $category, 'subject' => $subject,
                'status' => $status, 'priority' => $priority, 'assigned_to' => $staff['support'], 'last_activity_at' => $this->at($reply ? $created->addDay() : $created),
                'closed_at' => $closedAt ? $this->at($closedAt) : null, 'created_at' => $this->at($created), 'updated_at' => $this->at($created)]);
            DB::table('support_messages')->insert(['ticket_id' => $ticketId, 'tenant_id' => $t->id, 'author_side' => 'restaurant', 'author_name' => $owner($t),
                'body' => $ask, 'internal' => false, 'created_at' => $this->at($created)]);
            if ($reply) {
                DB::table('support_messages')->insert(['ticket_id' => $ticketId, 'tenant_id' => $t->id, 'author_side' => 'platform', 'author_name' => 'Demo Support',
                    'body' => $reply, 'internal' => false, 'created_at' => $this->at($created->addDay())]);
            }
            DB::table('support_messages')->insert(['ticket_id' => $ticketId, 'tenant_id' => $t->id, 'author_side' => 'platform', 'author_name' => 'Demo Support',
                'body' => 'Internal: checked the account history before replying.', 'internal' => true, 'created_at' => $this->at($created->addHours(2))]);
            DB::table('notifications')->insert(['audience' => 'platform', 'tenant_id' => $t->id, 'permission' => 'support.view', 'kind' => 'ticket_new',
                'title' => 'New ticket DEMO-T-'.sprintf('%05d', $i + 1).": {$subject}", 'link' => '/support/tickets', 'created_at' => $this->at($created)]);
            if ($reply) {
                DB::table('notifications')->insert(['audience' => 'restaurant', 'tenant_id' => $t->id, 'kind' => 'ticket_reply', 'title' => 'DineFlow replied to DEMO-T-'.sprintf('%05d', $i + 1),
                    'link' => '/help/support', 'read_at' => $i === 0 ? null : $this->at($created->addDays(2)), 'created_at' => $this->at($created->addDay())]);
            }
        }
    }

    /**
     * @param  Collection<int, Tenant>  $tenants
     * @param  array<string, int>  $plans
     */
    private function requests(Collection $tenants, array $plans): void
    {
        $now = CarbonImmutable::parse($this->now);
        $rows = [
            [4, 'upgrade', 'demo-growth', 'month', null, 'pending', 'Please move us to Growth so the AI waiter is on for our second floor.', null],
            [12, 'custom', null, null, 'We run four outlets in Gulshan and Banani and need one bill for all of them.', 'clarification', null, null],
            [8, 'renewal', 'demo-growth', 'year', null, 'completed', null, 'Renewal approved after payment.'],
        ];
        foreach ($rows as $i => [$index, $type, $planCode, $interval, $details, $status, $ask, $note]) {
            $t = $tenants[$index];
            $ownerId = DB::table('users')->where('tenant_id', $t->id)->where('role', 'owner')->value('id');
            $price = $planCode ? self::PLANS[$planCode][$interval === 'year' ? 3 : 2] : null;
            $invoiceId = null;
            if ($status === 'completed') {
                $start = $now->subDays(20)->startOfDay();
                $invoiceId = $this->invoice($t, null, 'Growth yearly plan (renewal)', $price, $start, $start, $start->addYear(), $start->addDays(1), null, 'subscription', 'paid');
            }
            $requestId = DB::table('subscription_requests')->insertGetId(['public_id' => (string) Str::ulid(), 'number' => sprintf('DEMO-R-%05d', $i + 1),
                'tenant_id' => $t->id, 'requested_by' => $ownerId, 'type' => $type, 'plan_id' => $planCode ? $plans[$planCode] : null,
                'plan_name' => $planCode ? self::PLANS[$planCode][0] : null, 'interval' => $interval, 'details' => $details ?? $ask,
                'status' => $status, 'invoice_id' => $invoiceId, 'approved_price_minor' => $status === 'completed' ? $price : null,
                'decided_by' => $status === 'pending' ? null : 'Demo Support', 'decided_at' => $status === 'pending' ? null : $this->at($now->subDays(19)),
                'decision_note' => $note, 'processed_at' => $status === 'completed' ? $this->at($now->subDays(18)) : null,
                'created_at' => $this->at($now->subDays(21 - $i)), 'updated_at' => $this->at($now)]);
            DB::table('subscription_request_events')->insert(['request_id' => $requestId, 'tenant_id' => $t->id, 'side' => 'restaurant',
                'actor' => 'Owner', 'type' => 'submitted', 'body' => $details ?? $ask, 'created_at' => $this->at($now->subDays(21 - $i))]);
            if ($status === 'clarification') {
                DB::table('subscription_request_events')->insert(['request_id' => $requestId, 'tenant_id' => $t->id, 'side' => 'platform',
                    'actor' => 'Demo Support', 'type' => 'clarification', 'body' => 'Which outlets need the same menu, and do you want one bill or one bill per outlet?', 'created_at' => $this->at($now->subDays(18))]);
            }
            DB::table('notifications')->insert(['audience' => 'platform', 'tenant_id' => $t->id, 'permission' => 'requests.view', 'kind' => 'request_new',
                'title' => 'New subscription request DEMO-R-'.sprintf('%05d', $i + 1), 'link' => '/support/requests', 'created_at' => $this->at($now->subDays(21 - $i))]);
        }
    }

    /**
     * @param  Collection<int, Tenant>  $tenants
     */
    private function usage(Collection $tenants): void
    {
        $now = CarbonImmutable::parse($this->now);
        $rows = [];
        foreach ($tenants as $t) {
            for ($back = 179; $back >= 0; $back--) {
                $day = $now->subDays($back)->setTime(12, 0);
                for ($i = mt_rand(0, 4); $i > 0; $i--) {
                    $groq = mt_rand(1, 100) <= 35;
                    $status = mt_rand(1, 100) <= 92 ? 'ok' : ['quota', 'timeout', 'unavailable'][mt_rand(0, 2)];
                    $rows[] = ['tenant_id' => $t->id, 'provider' => $groq ? 'groq' : 'gemini', 'model' => $groq ? 'openai/gpt-oss-20b' : 'gemini-2.5-flash',
                        'input_tokens' => $status === 'ok' ? mt_rand(600, 2400) : 0, 'output_tokens' => $status === 'ok' ? mt_rand(80, 420) : 0,
                        'latency_ms' => mt_rand(900, 6000), 'status' => $status, 'tokens_estimated' => $groq, 'created_at' => $this->at($day->addMinutes(mt_rand(0, 600)))];
                }
            }
        }
        foreach (array_chunk($rows, 1000) as $chunk) {
            DB::table('assistant_usage')->insert($chunk);
        }
    }

    /**
     * @param  Collection<int, Tenant>  $tenants
     */
    private function audit(Collection $tenants): void
    {
        $now = CarbonImmutable::parse($this->now);
        $rows = [];
        foreach ([[0, 'restaurant_created', 6], [3, 'subscription_created', 5], [5, 'invoice_issued', 3], [9, 'payment_recorded', 2], [7, 'subscription_canceled', 1]] as $i => [$index, $action, $days]) {
            $t = $tenants[$index];
            $rows[] = ['user_id' => null, 'actor_name' => 'Demo Super Admin', 'action' => $action, 'restaurant_id' => $t->id, 'restaurant_name' => $t->name,
                'meta' => json_encode(['demo' => true]), 'ip' => '127.0.0.1', 'created_at' => $this->at($now->subDays($days)->setTime(9, $i))];
        }
        DB::table('platform_audit_logs')->insert($rows);
    }

    /** Test messages only, to fictional addresses. */
    private function messages(): void
    {
        if (DB::table('platform_messages')->where('created_by', self::TAG)->exists()) {
            return;
        }
        $now = CarbonImmutable::now('UTC');
        $tenants = DB::table('tenants')->where('slug', 'like', 'demo-%')->orderBy('id')->limit(6)->get(['id', 'name', 'slug']);
        $rows = [];
        foreach ($tenants as $i => $t) {
            foreach (['sms' => '01700000'.str_pad((string) $i, 3, '0', STR_PAD_LEFT), 'whatsapp' => '01800000'.str_pad((string) $i, 3, '0', STR_PAD_LEFT), 'email' => 'owner@'.$t->slug.'.demo.dineflow.test'] as $channel => $to) {
                $failed = $i === 3 && $channel === 'sms';
                $rows[] = ['channel' => $channel, 'provider' => 'mock', 'is_test' => true, 'tenant_id' => $t->id, 'recipient' => $to,
                    'subject' => $channel === 'email' ? 'Your DineFlow invoice is ready' : null, 'body' => "Hello {$t->name}, your DineFlow invoice is ready.",
                    'status' => $failed ? 'failed' : 'sent', 'error' => $failed ? 'The provider did not accept the message.' : null,
                    'created_by' => self::TAG, 'created_at' => $this->at($now->subDays($i)->subHours(2))];
            }
        }
        if ($rows !== []) {
            DB::table('platform_messages')->insert($rows);
        }
    }

    private function at(CarbonInterface $when): string
    {
        return CarbonImmutable::instance($when)->utc()->format('Y-m-d H:i:s');
    }
}
