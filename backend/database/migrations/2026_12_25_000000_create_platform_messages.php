<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Messages DineFlow staff sent by SMS, WhatsApp or email. Platform data: restaurants never read it. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('platform_messages', function (Blueprint $table) {
            $table->id();
            $table->string('channel', 10); // sms | whatsapp | email
            $table->string('provider', 20);
            $table->boolean('is_test');
            $table->foreignId('tenant_id')->nullable()->constrained('tenants')->nullOnDelete(); // the restaurant it is about
            $table->string('recipient', 190);
            $table->string('subject', 160)->nullable();
            $table->text('body');
            $table->string('status', 8); // sent | failed
            $table->string('error', 200)->nullable();
            $table->string('created_by', 120)->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
            $table->index(['channel', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('platform_messages');
    }
};
