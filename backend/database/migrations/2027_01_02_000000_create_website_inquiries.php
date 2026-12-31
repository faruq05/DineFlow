<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Messages and demo requests sent from the public website. They belong to DineFlow, not to a restaurant. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('website_inquiries', function (Blueprint $table) {
            $table->id();
            $table->char('public_id', 26)->unique();
            $table->string('idempotency_key', 100)->unique();
            $table->char('request_hash', 64);
            $table->string('kind', 8); // contact | demo
            $table->string('topic', 16)->nullable(); // contact only: general | onboarding | subscription | partnership | support
            $table->string('name', 80);
            $table->string('email', 160);
            $table->string('phone', 32)->nullable();
            $table->string('restaurant_name', 120)->nullable();
            $table->string('restaurant_type', 24)->nullable();
            $table->unsignedSmallInteger('branches')->nullable();
            $table->string('preferred_time', 120)->nullable();
            $table->text('message')->nullable();
            $table->string('status', 12)->default('new')->index(); // new | contacted | closed
            $table->text('note')->nullable(); // DineFlow staff only
            $table->foreignId('handled_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('handled_at')->nullable();
            $table->timestamps();
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('website_inquiries');
    }
};
