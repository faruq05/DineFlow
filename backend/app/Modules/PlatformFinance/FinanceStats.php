<?php

namespace App\Modules\PlatformFinance;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Money figures for the platform overview, worked out from invoices, payments, refunds and subscriptions only.
 * Expenses and profit are reported by the finance phase; until that is set up they are returned as null, never as zero.
 */
class FinanceStats
{
    /** @return array<string, mixed> */
    public function overview(int $days): array
    {
        $now = CarbonImmutable::now('UTC');
        $since = $now->subDays($days);
        $books = new Books;

        $live = DB::table('platform_subscriptions')->whereIn('status', Billing::LIVE)->get(['status', 'price_minor', 'interval', 'tenant_id']);
        $mrr = $live->whereIn('status', ['active', 'past_due'])->sum(fn (stdClass $s) => Billing::monthly((int) $s->price_minor, $s->interval));

        $open = DB::table('platform_invoices as i')->where('i.status', 'open')
            ->selectRaw('i.id, i.total_minor, i.due_at, coalesce((select sum(amount_minor) from platform_payments p where p.invoice_id = i.id), 0) as paid')->get();
        $outstanding = (int) $open->sum(fn (stdClass $i) => max(0, (int) $i->total_minor - (int) $i->paid));
        $overdueAmount = (int) $open->filter(fn (stdClass $i) => strtotime((string) $i->due_at) < $now->getTimestamp())->sum(fn (stdClass $i) => max(0, (int) $i->total_minor - (int) $i->paid));

        $collectedIn = (int) DB::table('platform_payments')->where('is_test', false)->where('received_at', '>=', $since)->sum('amount_minor');
        $refundedIn = (int) DB::table('platform_refunds')->where('refunded_at', '>=', $since)->sum('amount_minor');
        $collectedAll = (int) DB::table('platform_payments')->where('is_test', false)->sum('amount_minor') - (int) DB::table('platform_refunds')->sum('amount_minor');

        $renewals = DB::table('platform_subscriptions as s')->join('tenants as t', 't.id', '=', 's.tenant_id')->whereIn('s.status', ['active', 'past_due', 'trialing'])
            ->where('s.current_period_end', '<=', $now->addDays(14))->orderBy('s.current_period_end')->limit(10)
            ->get(['t.name as restaurant', 't.public_id as restaurant_id', 's.plan_name', 's.interval', 's.price_minor', 's.current_period_end', 's.cancel_at_period_end'])
            ->map(fn (stdClass $s) => ['restaurant' => $s->restaurant, 'restaurant_id' => $s->restaurant_id, 'plan' => $s->plan_name, 'interval' => $s->interval,
                'price_minor' => (int) $s->price_minor, 'period_end' => $s->current_period_end, 'ending' => (bool) $s->cancel_at_period_end])->all();

        $overdue = DB::table('platform_invoices as i')->join('tenants as t', 't.id', '=', 'i.tenant_id')->where('i.status', 'open')->where('i.due_at', '<', $now)
            ->orderBy('i.due_at')->limit(10)->get(['i.public_id', 'i.number', 'i.total_minor', 'i.due_at', 't.name as restaurant', 't.public_id as restaurant_id'])
            ->map(fn (stdClass $i) => ['id' => $i->public_id, 'number' => $i->number, 'restaurant' => $i->restaurant, 'restaurant_id' => $i->restaurant_id,
                'total_minor' => (int) $i->total_minor, 'due_at' => $i->due_at])->all();

        $payments = DB::table('platform_payments as p')->join('tenants as t', 't.id', '=', 'p.tenant_id')->join('platform_invoices as i', 'i.id', '=', 'p.invoice_id')
            ->orderByDesc('p.received_at')->limit(8)->get(['p.public_id', 'p.amount_minor', 'p.method', 'p.received_at', 'i.number', 't.name as restaurant'])
            ->map(fn (stdClass $p) => ['id' => $p->public_id, 'amount_minor' => (int) $p->amount_minor, 'method' => $p->method, 'at' => $p->received_at, 'invoice' => $p->number, 'restaurant' => $p->restaurant])->all();

        $registrations = DB::table('tenants as t')->orderByDesc('t.id')->limit(8)->get(['t.name', 't.public_id', 't.created_at'])
            ->map(fn (stdClass $t) => ['name' => $t->name, 'id' => $t->public_id, 'at' => $t->created_at,
                'subscribed' => DB::table('platform_subscriptions')->whereIn('status', Billing::LIVE)->where('tenant_id', DB::table('tenants')->where('public_id', $t->public_id)->value('id'))->exists()])->all();

        return [
            'currency' => Billing::currency(),
            'period_days' => $days,
            'subscriptions' => [
                'active' => $live->whereIn('status', ['active', 'past_due'])->count(),
                'trialing' => $live->where('status', 'trialing')->count(),
                'past_due' => $live->where('status', 'past_due')->count(),
                'restaurants_without' => DB::table('tenants')->count() - $live->pluck('tenant_id')->unique()->count(),
            ],
            'mrr_minor' => (int) $mrr,
            'arr_minor' => (int) $mrr * 12,
            'collected_in_period_minor' => $collectedIn - $refundedIn,
            'collected_total_minor' => $collectedAll,
            'outstanding_minor' => $outstanding,
            'overdue_minor' => $overdueAmount,
            'expenses_minor' => $books->isSetUp() ? (int) DB::table('platform_expenses')->where('status', '<>', 'void')->where('incurred_on', '>=', $since->toDateString())->sum('amount_minor') : null,
            'net_profit_minor' => null, // the profit and loss phase defines it; never shown as a made-up zero
            'books_set_up' => $books->isSetUp(),
            'upcoming_renewals' => $renewals,
            'overdue_invoices' => $overdue,
            'recent_payments' => $payments,
            'recent_registrations' => $registrations,
        ];
    }
}
