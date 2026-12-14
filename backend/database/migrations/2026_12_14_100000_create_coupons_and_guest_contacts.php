<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('coupons', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('code', 20);
            $table->string('kind', 10); // percent (value in basis points) or amount (minor units)
            $table->unsignedInteger('value');
            $table->timestamp('expires_at');
            $table->string('source', 20)->default('manual');
            $table->foreignId('used_order_id')->nullable()->constrained('orders')->nullOnDelete();
            $table->timestamp('used_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'code']);
        });
        // Guests who ordered, kept so a visit can be followed up. Email only with consent.
        Schema::create('guest_contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('phone', 20);
            $table->string('name', 80);
            $table->string('email', 160)->nullable();
            $table->timestamp('consent_at')->nullable();
            $table->string('unsubscribe_token', 64)->unique();
            $table->timestamp('last_visit_at')->nullable();
            $table->timestamp('followed_up_at')->nullable();
            $table->timestamps();
            $table->unique(['tenant_id', 'phone']);
        });
        Schema::table('orders', fn (Blueprint $table) => $table->unsignedBigInteger('discount_minor')->default(0));
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $table) => $table->dropColumn('discount_minor'));
        Schema::dropIfExists('guest_contacts');
        Schema::dropIfExists('coupons');
    }
};
