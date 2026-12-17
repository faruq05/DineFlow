<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** AI waiter memory, restaurant configuration with versions, playground chats and monitoring. Additive only. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('assistant_conversations', function (Blueprint $t) {
            $t->string('kind', 12)->default('guest'); // guest | playground
            $t->foreignId('user_id')->nullable()->constrained()->cascadeOnDelete(); // playground owner
            $t->json('memory')->nullable();
            $t->text('summary')->nullable();
            $t->unsignedBigInteger('summary_upto_id')->nullable();
            $t->json('pending')->nullable(); // a cart change waiting for the guest's confirmation
            $t->json('test_cart')->nullable(); // playground only
            $t->foreignId('dining_table_id')->nullable()->change();
            $t->foreignId('guest_id')->nullable()->change();
        });

        Schema::table('assistant_messages', function (Blueprint $t) {
            $t->json('events')->nullable(); // tool calls, cart actions, reply checks
        });

        Schema::table('assistant_usage', function (Blueprint $t) {
            $t->unsignedInteger('config_version')->nullable();
            $t->unsignedSmallInteger('tool_ok')->default(0);
            $t->unsignedSmallInteger('tool_failed')->default(0);
            $t->unsignedSmallInteger('guarded')->default(0);
            $t->string('error_detail', 300)->nullable();
            $t->string('purpose', 12)->default('turn'); // turn | summary
            $t->boolean('is_test')->default(false);
        });

        Schema::create('assistant_configs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->unique()->constrained()->cascadeOnDelete();
            $t->json('draft')->nullable();
            $t->foreignId('draft_updated_by')->nullable()->constrained('users')->nullOnDelete();
            $t->unsignedBigInteger('published_version_id')->nullable();
            $t->timestamps();
        });

        Schema::create('assistant_config_versions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->unsignedInteger('version');
            $t->json('config');
            $t->foreignId('published_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('published_at');
            $t->unique(['tenant_id', 'version']);
        });

        Schema::create('assistant_access_logs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->string('action', 10); // list | view | delete
            $t->string('conversation_public_id', 26)->nullable();
            $t->timestamp('created_at')->useCurrent();
            $t->index(['tenant_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assistant_access_logs');
        Schema::dropIfExists('assistant_config_versions');
        Schema::dropIfExists('assistant_configs');
        Schema::table('assistant_usage', fn (Blueprint $t) => $t->dropColumn(['config_version', 'tool_ok', 'tool_failed', 'guarded', 'error_detail', 'purpose', 'is_test']));
        Schema::table('assistant_messages', fn (Blueprint $t) => $t->dropColumn('events'));
        Schema::table('assistant_conversations', function (Blueprint $t) {
            $t->dropConstrainedForeignId('user_id');
            $t->dropColumn(['kind', 'memory', 'summary', 'summary_upto_id', 'pending', 'test_cart']);
        });
    }
};
