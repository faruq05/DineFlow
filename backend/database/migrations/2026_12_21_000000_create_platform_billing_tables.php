<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * DineFlow's own billing: plans, restaurant subscriptions, invoices, payments, refunds.
 * Platform data. Separate from restaurant tables (orders, payments, expenses), never read by restaurant APIs.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('platform_accounts', function (Blueprint $table) {
            $table->id();
            $table->string('name', 80)->unique();
            $table->string('type', 8); // cash | bank | mfs
            $table->char('currency', 3);
            $table->bigInteger('opening_balance_minor')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('platform_plans', function (Blueprint $table) {
            $table->id();
            $table->string('code', 40)->unique();
            $table->string('name', 80);
            $table->string('description', 300)->nullable();
            $table->json('features'); // list of feature keys
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
        });

        Schema::create('platform_plan_prices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('plan_id')->constrained('platform_plans')->cascadeOnDelete();
            $table->string('interval', 8); // month | quarter | year
            $table->unsignedBigInteger('amount_minor');
            $table->unique(['plan_id', 'interval']);
        });

        Schema::create('platform_plan_limits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('plan_id')->constrained('platform_plans')->cascadeOnDelete();
            $table->string('key', 40);
            $table->unsignedBigInteger('value')->nullable(); // null = unlimited
            $table->unique(['plan_id', 'key']);
        });

        Schema::create('platform_subscriptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignId('plan_id')->constrained('platform_plans')->restrictOnDelete();
            $table->string('plan_name', 80); // snapshot
            $table->string('interval', 8);
            $table->char('currency', 3);
            $table->unsignedBigInteger('list_price_minor');
            $table->unsignedTinyInteger('discount_percent')->default(0);
            $table->unsignedBigInteger('custom_price_minor')->nullable();
            $table->unsignedBigInteger('price_minor'); // what each period is charged
            $table->string('status', 10)->index(); // trialing | active | past_due | canceled | expired
            $table->timestamp('started_at');
            $table->timestamp('trial_ends_at')->nullable();
            $table->timestamp('current_period_start');
            $table->timestamp('current_period_end')->index();
            $table->boolean('cancel_at_period_end')->default(false);
            $table->timestamp('canceled_at')->nullable();
            $table->string('cancel_reason', 200)->nullable();
            $table->timestamps();
            $table->index('tenant_id');
        });
        // One live subscription per restaurant.
        DB::statement("create unique index platform_subscriptions_one_live on platform_subscriptions (tenant_id) where status in ('trialing','active','past_due')");

        Schema::create('platform_subscription_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subscription_id')->constrained('platform_subscriptions')->cascadeOnDelete();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('type', 24);
            $table->json('detail')->nullable();
            $table->string('actor', 120)->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
        });

        Schema::create('platform_invoices', function (Blueprint $table) {
            $table->id();
            $table->char('public_id', 26)->unique();
            $table->string('number', 24)->unique();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignId('subscription_id')->nullable()->constrained('platform_subscriptions')->nullOnDelete();
            $table->string('kind', 12); // subscription | setup | addon | usage | other
            $table->string('status', 8)->index(); // open | paid | void
            $table->char('currency', 3);
            $table->unsignedBigInteger('subtotal_minor');
            $table->unsignedBigInteger('discount_minor')->default(0);
            $table->unsignedBigInteger('tax_minor')->default(0);
            $table->unsignedBigInteger('total_minor');
            $table->json('lines'); // snapshot of what was billed
            $table->json('customer'); // snapshot of who was billed
            $table->timestamp('period_start')->nullable();
            $table->timestamp('period_end')->nullable();
            $table->timestamp('issued_at')->index();
            $table->timestamp('due_at')->index();
            $table->timestamp('paid_at')->nullable();
            $table->timestamp('voided_at')->nullable();
            $table->string('void_reason', 200)->nullable();
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
            $table->index('tenant_id');
        });
        // A renewal can never be billed twice: one live invoice per subscription period.
        DB::statement("create unique index platform_invoices_one_per_period on platform_invoices (subscription_id, period_start) where kind = 'subscription' and status <> 'void'");

        Schema::create('platform_payments', function (Blueprint $table) {
            $table->id();
            $table->char('public_id', 26)->unique();
            $table->foreignId('invoice_id')->constrained('platform_invoices')->restrictOnDelete();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignId('account_id')->nullable()->constrained('platform_accounts')->nullOnDelete();
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->string('method', 8); // cash | bank | mfs | gateway
            $table->string('reference', 120)->nullable();
            $table->timestamp('received_at')->index();
            $table->string('recorded_by', 120)->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index('tenant_id');
        });

        Schema::create('platform_refunds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('payment_id')->constrained('platform_payments')->restrictOnDelete();
            $table->foreignId('invoice_id')->constrained('platform_invoices')->restrictOnDelete();
            $table->foreignId('account_id')->nullable()->constrained('platform_accounts')->nullOnDelete();
            $table->unsignedBigInteger('amount_minor');
            $table->string('reason', 200);
            $table->timestamp('refunded_at')->index();
            $table->string('recorded_by', 120)->nullable();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['platform_refunds', 'platform_payments', 'platform_invoices', 'platform_subscription_events', 'platform_subscriptions', 'platform_plan_limits', 'platform_plan_prices', 'platform_plans', 'platform_accounts'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
