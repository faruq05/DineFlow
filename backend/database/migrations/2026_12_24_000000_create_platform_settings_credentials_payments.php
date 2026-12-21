<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Platform settings, encrypted provider credentials, and online payment attempts (mock or real). Platform data only. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('platform_settings', function (Blueprint $table) {
            $table->string('key', 60)->primary();
            $table->string('value', 500)->nullable();
            $table->string('updated_by', 120)->nullable();
            $table->timestamps();
        });

        // The secret is stored encrypted with PLATFORM_CREDENTIALS_KEY. Only the last characters are kept in the clear, for display.
        Schema::create('platform_credentials', function (Blueprint $table) {
            $table->id();
            $table->string('provider', 30);
            $table->string('name', 60);
            $table->text('payload');
            $table->string('hint', 8)->nullable();
            $table->boolean('is_test')->default(true);
            $table->boolean('is_active')->default(true);
            $table->string('updated_by', 120)->nullable();
            $table->timestamps();
            $table->unique(['provider', 'name']);
        });

        // Test (mock) payments count against the invoice but never as cash: they are flagged and left out of cash figures.
        Schema::table('platform_payments', function (Blueprint $table) {
            $table->boolean('is_test')->default(false);
        });

        Schema::create('platform_payment_attempts', function (Blueprint $table) {
            $table->id();
            $table->char('public_id', 26)->unique();
            $table->foreignId('invoice_id')->constrained('platform_invoices')->restrictOnDelete();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('provider', 20);
            $table->boolean('is_test');
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->string('status', 10)->default('initiated'); // initiated | paid | failed
            $table->string('reference', 120)->unique(); // the provider's id for this attempt
            $table->text('checkout_url')->nullable();
            $table->string('gateway_state', 10)->nullable(); // mock only: what the test payer did
            $table->foreignId('payment_id')->nullable()->constrained('platform_payments')->nullOnDelete();
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
            $table->index(['invoice_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_payment_attempts');
        Schema::table('platform_payments', function (Blueprint $table) {
            $table->dropColumn('is_test');
        });
        Schema::dropIfExists('platform_credentials');
        Schema::dropIfExists('platform_settings');
    }
};
