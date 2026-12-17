<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A suspended restaurant cannot sign in staff or take orders; its data stays untouched.
        Schema::table('tenants', function (Blueprint $table) {
            $table->string('status', 12)->default('active')->index();
            $table->timestamp('suspended_at')->nullable();
            $table->string('suspended_reason', 200)->nullable();
        });

        // DineFlow's own record of what platform admins did. Not tenant data: restaurants never read it.
        Schema::create('platform_audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('actor_name', 120);
            $table->string('action', 40);
            // Not the owner of the row (this is no tenant's data), only the restaurant it is about.
            $table->foreignId('restaurant_id')->nullable()->constrained('tenants')->nullOnDelete();
            $table->string('restaurant_name', 120)->nullable();
            $table->json('meta')->nullable();
            $table->string('ip', 45)->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_audit_logs');
        Schema::table('tenants', fn (Blueprint $table) => $table->dropColumn(['status', 'suspended_at', 'suspended_reason']));
    }
};
