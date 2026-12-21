<?php

namespace App\Modules\PlatformFinance;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Cash and accounts for DineFlow's own books. An account balance is its opening balance plus every inflow
 * (payments received, other income, transfers in) minus every outflow (refunds, paid expenses, transfers out).
 * Transfers move money between accounts: they are never revenue and never an expense.
 */
class Books
{
    /** @return array<int, int> account id => balance in minor units */
    public function balances(): array
    {
        $out = DB::table('platform_accounts')->pluck('opening_balance_minor', 'id')->map(fn ($v) => (int) $v)->all();
        $add = function (string $table, string $column, string $amount, string $sign, ?string $where = null) use (&$out): void {
            $query = DB::table($table)->whereNotNull($column)->selectRaw("$column as account, sum($amount) as total")->groupBy($column);
            if ($where !== null) {
                $query->whereRaw($where);
            }
            foreach ($query->get() as $row) {
                $out[(int) $row->account] = ($out[(int) $row->account] ?? 0) + ($sign === '+' ? 1 : -1) * (int) $row->total;
            }
        };
        $add('platform_payments', 'account_id', 'amount_minor', '+');
        $add('platform_incomes', 'account_id', 'amount_minor', '+', "status = 'posted'");
        $add('platform_transfers', 'to_account_id', 'amount_minor', '+');
        $add('platform_refunds', 'account_id', 'amount_minor', '-');
        $add('platform_expenses', 'account_id', 'amount_minor', '-', "status = 'paid'");
        $add('platform_transfers', 'from_account_id', 'amount_minor', '-');
        $add('platform_investments', 'account_id', 'amount_minor', '+');
        $add('platform_distributions', 'account_id', 'amount_minor', '-', "status = 'paid'");
        $add('platform_commission_entries', 'account_id', 'amount_minor', '-', "status = 'paid'");

        return $out;
    }

    public function balance(int $accountId): int
    {
        return $this->balances()[$accountId] ?? 0;
    }

    /**
     * Every movement on one account, oldest first, with a running balance.
     *
     * @return list<array<string, mixed>>
     */
    public function transactions(int $accountId): array
    {
        $rows = [];
        $push = function (string $kind, string $label, int $amount, string $when, ?string $ref = null) use (&$rows): void {
            $rows[] = ['kind' => $kind, 'label' => $label, 'amount_minor' => $amount, 'at' => substr($when, 0, 10), 'sort' => $when, 'reference' => $ref];
        };
        foreach (DB::table('platform_payments as p')->join('platform_invoices as i', 'i.id', '=', 'p.invoice_id')->where('p.account_id', $accountId)->get(['p.amount_minor', 'p.received_at', 'p.reference', 'i.number']) as $r) {
            $push('payment', "Payment received, {$r->number}", (int) $r->amount_minor, (string) $r->received_at, $r->reference);
        }
        foreach (DB::table('platform_refunds as r')->join('platform_invoices as i', 'i.id', '=', 'r.invoice_id')->where('r.account_id', $accountId)->get(['r.amount_minor', 'r.refunded_at', 'r.reason', 'i.number']) as $r) {
            $push('refund', "Refund, {$r->number}", -(int) $r->amount_minor, (string) $r->refunded_at, $r->reason);
        }
        foreach (DB::table('platform_incomes')->where('account_id', $accountId)->where('status', 'posted')->get(['amount_minor', 'received_on', 'description']) as $r) {
            $push('income', $r->description, (int) $r->amount_minor, (string) $r->received_on);
        }
        foreach (DB::table('platform_expenses')->where('account_id', $accountId)->where('status', 'paid')->get(['amount_minor', 'paid_on', 'description', 'reference']) as $r) {
            $push('expense', $r->description, -(int) $r->amount_minor, (string) $r->paid_on, $r->reference);
        }
        foreach (DB::table('platform_transfers as t')->join('platform_accounts as o', 'o.id', '=', 't.to_account_id')->where('t.from_account_id', $accountId)->get(['t.amount_minor', 't.transferred_on', 'o.name', 't.note']) as $r) {
            $push('transfer_out', "Transfer to {$r->name}", -(int) $r->amount_minor, (string) $r->transferred_on, $r->note);
        }
        foreach (DB::table('platform_transfers as t')->join('platform_accounts as o', 'o.id', '=', 't.from_account_id')->where('t.to_account_id', $accountId)->get(['t.amount_minor', 't.transferred_on', 'o.name', 't.note']) as $r) {
            $push('transfer_in', "Transfer from {$r->name}", (int) $r->amount_minor, (string) $r->transferred_on, $r->note);
        }
        foreach (DB::table('platform_investments as v')->join('platform_shareholders as h', 'h.id', '=', 'v.shareholder_id')->where('v.account_id', $accountId)->get(['v.amount_minor', 'v.invested_on', 'h.name', 'v.note']) as $r) {
            $push('investment', "Investment from {$r->name}", (int) $r->amount_minor, (string) $r->invested_on, $r->note);
        }
        foreach (DB::table('platform_distributions')->where('account_id', $accountId)->where('status', 'paid')->get(['amount_minor', 'paid_on', 'period_from', 'period_to']) as $r) {
            $push('distribution', 'Profit distribution, '.substr((string) $r->period_from, 0, 10).' to '.substr((string) $r->period_to, 0, 10), -(int) $r->amount_minor, (string) $r->paid_on);
        }
        foreach (DB::table('platform_commission_entries as e')->join('platform_commission_agreements as a', 'a.id', '=', 'e.agreement_id')->where('e.account_id', $accountId)->where('e.status', 'paid')->get(['e.amount_minor', 'e.paid_on', 'e.period_from', 'e.period_to', 'a.recipient']) as $r) {
            $push('commission', "Commission to {$r->recipient}, ".substr((string) $r->period_from, 0, 10).' to '.substr((string) $r->period_to, 0, 10), -(int) $r->amount_minor, (string) $r->paid_on);
        }
        usort($rows, fn (array $a, array $b) => strcmp((string) $a['sort'], (string) $b['sort']));
        $running = (int) DB::table('platform_accounts')->where('id', $accountId)->value('opening_balance_minor');
        foreach ($rows as &$row) {
            $running += $row['amount_minor'];
            $row['balance_minor'] = $running;
            unset($row['sort']);
        }

        return $rows;
    }

    /** Whether anything has ever moved on the account (its opening balance and currency are then fixed). */
    public function used(int $accountId): bool
    {
        return DB::table('platform_payments')->where('account_id', $accountId)->exists()
            || DB::table('platform_refunds')->where('account_id', $accountId)->exists()
            || DB::table('platform_incomes')->where('account_id', $accountId)->exists()
            || DB::table('platform_expenses')->where('account_id', $accountId)->exists()
            || DB::table('platform_investments')->where('account_id', $accountId)->exists()
            || DB::table('platform_distributions')->where('account_id', $accountId)->exists()
            || DB::table('platform_commission_entries')->where('account_id', $accountId)->exists()
            || DB::table('platform_transfers')->where('from_account_id', $accountId)->orWhere('to_account_id', $accountId)->exists();
    }

    /** True once the company books have anything in them; until then expenses and profit are "not set up", not zero. */
    public function isSetUp(): bool
    {
        return DB::table('platform_accounts')->exists() || DB::table('platform_expenses')->exists();
    }

    /**
     * Creates the expense entries that are due. Each due date is created once (the database refuses a repeat),
     * so the job is safe to run as often as needed. Returns how many were created.
     */
    public function generateRecurring(?CarbonImmutable $today = null): int
    {
        $today ??= CarbonImmutable::now(config('dineflow.platform_timezone', 'Asia/Dhaka'))->startOfDay();
        $created = 0;
        foreach (DB::table('platform_recurring_expenses')->where('is_active', true)->where('next_due_on', '<=', $today->toDateString())->get() as $r) {
            $due = CarbonImmutable::parse($r->next_due_on);
            // Compare calendar dates: the due date has no time or zone of its own.
            while ($due->toDateString() <= $today->toDateString()) {
                $created += $this->createDue($r, $due);
                $due = Billing::periodEnd($due, $r->interval);
            }
            DB::table('platform_recurring_expenses')->where('id', $r->id)->update(['next_due_on' => $due->toDateString(), 'updated_at' => now()]);
        }

        return $created;
    }

    private function createDue(stdClass $r, CarbonImmutable $due): int
    {
        $exists = DB::table('platform_expenses')->where('recurring_id', $r->id)->where('incurred_on', $due->toDateString())->exists();
        if ($exists) {
            return 0;
        }
        DB::table('platform_expenses')->insert([
            'category_id' => $r->category_id, 'recurring_id' => $r->id, 'vendor' => $r->vendor, 'description' => $r->description, 'amount_minor' => $r->amount_minor,
            'currency' => Billing::currency(), 'incurred_on' => $due->toDateString(), 'status' => 'unpaid', 'created_by' => 'recurring', 'created_at' => now(), 'updated_at' => now(),
        ]);

        return 1;
    }
}
