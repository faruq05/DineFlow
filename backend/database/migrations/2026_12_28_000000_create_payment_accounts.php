<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Each restaurant's own SSLCommerz store, and what an online payment needs to be finished. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->unique()->constrained('tenants')->cascadeOnDelete();
            $table->string('store_id', 100);
            $table->text('store_password'); // encrypted with PLATFORM_CREDENTIALS_KEY
            $table->boolean('is_sandbox')->default(true);
            $table->boolean('is_active')->default(false);
            $table->timestamps();
        });
        Schema::table('payments', function (Blueprint $table) {
            $table->text('redirect_url')->nullable();
            $table->text('return_url')->nullable(); // encrypted: it holds the table's QR token
            $table->string('provider_txn', 190)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('payments', fn (Blueprint $table) => $table->dropColumn(['redirect_url', 'return_url', 'provider_txn']));
        Schema::dropIfExists('payment_accounts');
    }
};
