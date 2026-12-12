<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('menu_items', function (Blueprint $table) {
            $table->ulid('public_id')->nullable()->unique();
            $table->json('tags')->nullable();
            $table->json('options')->nullable(); // [{id,label,required,choices:[{id,label,price_minor}]}]
            $table->string('emoji', 16)->nullable();
        });
        foreach (DB::table('menu_items')->whereNull('public_id')->pluck('id') as $id) {
            DB::table('menu_items')->where('id', $id)->update(['public_id' => (string) Str::ulid()]);
        }

        Schema::create('table_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('dining_table_id')->constrained()->cascadeOnDelete();
            $table->string('status', 10)->default('open');
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'status']);
        });
        DB::statement("CREATE UNIQUE INDEX table_sessions_one_open ON table_sessions (dining_table_id) WHERE status = 'open'");

        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->ulid('public_id')->unique();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('table_session_id')->constrained()->cascadeOnDelete();
            $table->foreignId('dining_table_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('number');
            $table->string('table_name', 40);
            $table->string('customer_name', 80);
            $table->string('customer_phone', 20);
            $table->string('status', 12)->default('New');
            $table->string('payment_status', 16)->default('Unpaid');
            $table->char('currency', 3);
            $table->unsignedBigInteger('subtotal_minor');
            $table->unsignedBigInteger('service_charge_minor');
            $table->unsignedBigInteger('tax_minor');
            $table->unsignedBigInteger('total_minor');
            $table->unsignedInteger('service_charge_bps');
            $table->unsignedInteger('tax_bps');
            $table->string('idempotency_key', 100);
            $table->char('request_hash', 64);
            $table->timestamps();
            $table->unique(['tenant_id', 'idempotency_key']);
            $table->unique(['tenant_id', 'number']);
            $table->index(['tenant_id', 'status']);
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('menu_item_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 120);       // snapshot
            $table->unsignedBigInteger('unit_price_minor'); // snapshot incl. choices
            $table->unsignedInteger('qty');
            $table->json('choices')->nullable(); // snapshot of chosen labels/prices
            $table->string('note', 200)->nullable();
            $table->timestamps();
        });

        Schema::create('order_status_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->string('from_status', 12)->nullable();
            $table->string('to_status', 12);
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('otp_challenges', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->string('phone', 20);
            $table->char('code_hash', 64);
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->timestamp('expires_at');
            $table->char('token_hash', 64)->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'phone']);
        });
    }

    public function down(): void
    {
        foreach (['otp_challenges', 'order_status_logs', 'order_items', 'orders', 'table_sessions'] as $t) {
            Schema::dropIfExists($t);
        }
        Schema::table('menu_items', fn (Blueprint $t) => $t->dropColumn(['public_id', 'tags', 'options', 'emoji']));
    }
};
