<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** AI waiter: one conversation per guest, its messages, and a usage row for every model call. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('assistant_conversations', function (Blueprint $t) {
            $t->id();
            $t->ulid('public_id')->unique();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('dining_table_id')->constrained()->cascadeOnDelete();
            $t->foreignId('guest_id')->constrained('table_guests')->cascadeOnDelete();
            $t->string('locale', 8)->default('en');
            $t->timestamp('last_active_at')->nullable();
            $t->timestamps();
            $t->index(['tenant_id', 'guest_id']);
        });

        Schema::create('assistant_messages', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('conversation_id')->constrained('assistant_conversations')->cascadeOnDelete();
            $t->string('role', 10); // guest | assistant
            $t->text('text');
            $t->json('blocks')->nullable(); // item ids only; cards are rebuilt from the menu when shown
            $t->timestamps();
            $t->index(['tenant_id', 'conversation_id']);
        });

        Schema::create('assistant_usage', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('conversation_id')->nullable()->constrained('assistant_conversations')->nullOnDelete();
            $t->string('provider', 20)->nullable();
            $t->string('model', 80)->nullable();
            $t->unsignedInteger('input_tokens')->default(0);
            $t->unsignedInteger('output_tokens')->default(0);
            $t->unsignedInteger('latency_ms')->default(0);
            $t->string('status', 20); // ok | quota | timeout | unavailable | breaker_open | capped | error
            $t->timestamp('created_at')->useCurrent();
            $t->index(['tenant_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assistant_usage');
        Schema::dropIfExists('assistant_messages');
        Schema::dropIfExists('assistant_conversations');
    }
};
