<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * DineFlow's equity: shareholders and the share ledger, investments, profit distributions and restaurant-referral style
 * commissions. Ownership is always read from the share ledger, never typed in. Platform data only.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('platform_shareholders', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('email', 160)->nullable();
            $table->boolean('is_active')->default(true);
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
        });

        // Investments are cash in for shares. The cash is an account inflow; the shares are an issue row in the ledger.
        Schema::create('platform_investments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('shareholder_id')->constrained('platform_shareholders')->restrictOnDelete();
            $table->foreignId('account_id')->constrained('platform_accounts')->restrictOnDelete();
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->date('invested_on')->index();
            $table->string('note', 200)->nullable();
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
        });

        // The ownership ledger. Shares are never edited: a correction is a new row.
        Schema::create('platform_share_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('shareholder_id')->constrained('platform_shareholders')->restrictOnDelete();
            $table->string('type', 12); // issue | transfer_in | transfer_out
            $table->unsignedBigInteger('shares');
            $table->foreignId('counterparty_id')->nullable()->constrained('platform_shareholders')->restrictOnDelete();
            $table->foreignId('investment_id')->nullable()->constrained('platform_investments')->restrictOnDelete();
            $table->date('transacted_on')->index();
            $table->string('note', 200)->nullable();
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
        });

        Schema::create('platform_distributions', function (Blueprint $table) {
            $table->id();
            $table->date('period_from');
            $table->date('period_to');
            $table->date('record_date')->index();
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->string('status', 8)->default('declared'); // declared | paid
            $table->foreignId('account_id')->nullable()->constrained('platform_accounts')->restrictOnDelete(); // set when paid
            $table->date('paid_on')->nullable();
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
        });

        // Each holder's share of a declared distribution, fixed when it is declared (the record date decides who gets it).
        Schema::create('platform_distribution_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('distribution_id')->constrained('platform_distributions')->cascadeOnDelete();
            $table->foreignId('shareholder_id')->constrained('platform_shareholders')->restrictOnDelete();
            $table->unsignedBigInteger('shares');
            $table->unsignedBigInteger('amount_minor');
            $table->timestamps();
            $table->unique(['distribution_id', 'shareholder_id']);
        });

        Schema::create('platform_commission_agreements', function (Blueprint $table) {
            $table->id();
            $table->string('recipient', 120);
            $table->string('type', 8); // percent | fixed
            $table->string('basis', 12)->nullable(); // percent only: revenue | net_profit
            $table->unsignedInteger('rate_bp')->nullable(); // percent only, in basis points (1000 = 10%)
            $table->unsignedBigInteger('fixed_minor')->nullable(); // fixed only, per period
            $table->date('starts_on');
            $table->date('ends_on')->nullable();
            $table->boolean('is_active')->default(true);
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
        });

        // One entry per agreement and period. The basis is stored with the entry so the amount can always be explained.
        Schema::create('platform_commission_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('agreement_id')->constrained('platform_commission_agreements')->restrictOnDelete();
            $table->date('period_from');
            $table->date('period_to');
            $table->bigInteger('basis_minor')->nullable();
            $table->unsignedBigInteger('amount_minor');
            $table->string('status', 8)->default('earned'); // earned | paid
            $table->date('paid_on')->nullable();
            $table->foreignId('account_id')->nullable()->constrained('platform_accounts')->restrictOnDelete();
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
            $table->unique(['agreement_id', 'period_from', 'period_to']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_commission_entries');
        Schema::dropIfExists('platform_commission_agreements');
        Schema::dropIfExists('platform_distribution_payouts');
        Schema::dropIfExists('platform_distributions');
        Schema::dropIfExists('platform_share_transactions');
        Schema::dropIfExists('platform_investments');
        Schema::dropIfExists('platform_shareholders');
    }
};
