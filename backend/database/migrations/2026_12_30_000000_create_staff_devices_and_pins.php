<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Staff PIN sign-in: a PIN per waiter or kitchen user, and the restaurant's enrolled devices. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->string('pin_hash')->nullable());
        Schema::create('staff_devices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('name', 80);
            $table->string('code_hash', 64)->unique();   // SHA-256 of the one-time enrolment code
            $table->string('token_hash', 64)->nullable()->unique(); // SHA-256 of the device's secret, once enrolled
            $table->timestamp('code_expires_at');
            $table->timestamp('enrolled_at')->nullable();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
            $table->index('tenant_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_devices');
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('pin_hash'));
    }
};
