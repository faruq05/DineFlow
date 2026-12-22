<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Removes only the development demo data: restaurants whose slug starts with `demo-`, their staff and every
 * platform record the demo seeders created (tagged `demo`, or named "Demo …"). Real records are never matched.
 */
class DemoRemove extends Command
{
    protected $signature = 'dineflow:demo:remove {--force : Actually delete. Without it, only shows what would go}';

    protected $description = 'Remove the demo restaurants, staff and platform records created by the demo seeders';

    public function handle(): int
    {
        if (app()->isProduction() || config('app.env') === 'production') {
            $this->error('Refusing to remove demo data in production.');

            return self::FAILURE;
        }

        $tenants = DB::table('tenants')->where('slug', 'like', 'demo-%')->pluck('id');
        $demoUsers = DB::table('users')->where(fn ($q) => $q->whereIn('tenant_id', $tenants)
            ->orWhere(fn ($p) => $p->whereNull('tenant_id')->where('email', 'like', '%@platform.demo.dineflow.test')))->pluck('id');
        $demoOrders = DB::table('orders')->whereIn('tenant_id', $tenants)->count();

        $this->line(sprintf('Demo restaurants: %d (with %d orders), demo staff accounts: %d.', $tenants->count(), $demoOrders, $demoUsers->count()));
        if (! $this->option('force')) {
            $this->warn('Nothing deleted. Run again with --force to remove all demo data.');

            return self::SUCCESS;
        }

        DB::transaction(function () use ($tenants, $demoUsers) {
            $shareholders = DB::table('platform_shareholders')->where('created_by', 'demo')->pluck('id');
            $investments = DB::table('platform_investments')->where('created_by', 'demo')->pluck('id');
            $payments = DB::table('platform_payments')->whereIn('tenant_id', $tenants)->pluck('id');
            $agreements = DB::table('platform_commission_agreements')->where('recipient', 'like', 'Demo %')->pluck('id');
            $distributions = DB::table('platform_distributions')->where('created_by', 'demo')->pluck('id');

            DB::table('personal_access_tokens')->where('tokenable_type', 'App\\Models\\User')->whereIn('tokenable_id', $demoUsers)->delete();

            // Platform money first: refunds and attempts, then payments and invoices (they reference each other).
            DB::table('platform_refunds')->whereIn('payment_id', $payments)->delete();
            DB::table('platform_payment_attempts')->whereIn('tenant_id', $tenants)->delete();
            DB::table('platform_payments')->whereIn('id', $payments)->delete();
            DB::table('platform_invoices')->whereIn('tenant_id', $tenants)->delete();

            DB::table('platform_commission_entries')->whereIn('agreement_id', $agreements)->delete();
            DB::table('platform_commission_agreements')->whereIn('id', $agreements)->delete();
            DB::table('platform_distributions')->whereIn('id', $distributions)->delete();
            DB::table('platform_distribution_payouts')->whereIn('shareholder_id', $shareholders)->delete();
            DB::table('platform_share_transactions')->whereIn('shareholder_id', $shareholders)
                ->orWhereIn('counterparty_id', $shareholders)->orWhereIn('investment_id', $investments)->delete();
            DB::table('platform_investments')->whereIn('id', $investments)->delete();
            DB::table('platform_shareholders')->whereIn('id', $shareholders)->delete();

            DB::table('platform_messages')->where('created_by', 'demo')->delete();
            DB::table('platform_expenses')->where('created_by', 'demo')->delete();
            DB::table('platform_recurring_expenses')->where('created_by', 'demo')->delete();
            DB::table('platform_incomes')->where('created_by', 'demo')->delete();
            DB::table('platform_transfers')->where('created_by', 'demo')->delete();
            DB::table('platform_accounts')->where('name', 'like', 'Demo %')->delete();

            // Subscriptions, tickets and requests belong to the demo restaurants and go with them.
            DB::table('platform_subscriptions')->whereIn('tenant_id', $tenants)->delete();
            DB::table('platform_audit_logs')->where('actor_name', 'Demo Super Admin')->delete();
            DB::table('platform_plans')->where('code', 'like', 'demo-%')->delete();

            DB::table('users')->whereIn('id', $demoUsers)->update(['platform_role_id' => null]);
            DB::table('users')->whereIn('id', $demoUsers)->delete();
            DB::table('platform_roles')->whereIn('name', ['Demo finance', 'Demo support'])->delete();

            // Restaurants last: the database removes their menus, orders, staff rows and tickets with them.
            DB::table('tenants')->whereIn('id', $tenants)->delete();
        });

        $this->info('Demo data removed. Real restaurants, Urban Plate and every other record were left alone.');

        return self::SUCCESS;
    }
}
