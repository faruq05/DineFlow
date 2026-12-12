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
        Schema::table('dining_tables', fn (Blueprint $t) => $t->string('area', 40)->nullable());

        Schema::table('menu_items', function (Blueprint $t) {
            $t->unsignedSmallInteger('calories')->nullable();
            $t->unsignedSmallInteger('prep_minutes')->nullable();
        });

        Schema::table('table_sessions', fn (Blueprint $t) => $t->ulid('public_id')->nullable()->unique());
        foreach (DB::table('table_sessions')->whereNull('public_id')->pluck('id') as $id) {
            DB::table('table_sessions')->where('id', $id)->update(['public_id' => (string) Str::ulid()]);
        }

        Schema::create('payments', function (Blueprint $t) {
            $t->id();
            $t->ulid('public_id')->unique();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('table_session_id')->constrained()->cascadeOnDelete();
            $t->string('method', 10);                 // cash | card | online
            $t->string('status', 16)->default('Pending');
            $t->unsignedBigInteger('amount_minor');
            $t->char('currency', 3);
            $t->string('provider_ref', 100)->nullable();
            $t->string('idempotency_key', 100);
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->timestamp('paid_at')->nullable();
            $t->timestamp('refunded_at')->nullable();
            $t->string('refund_reason', 200)->nullable();
            $t->timestamps();
            $t->unique(['tenant_id', 'idempotency_key']);
            $t->index(['tenant_id', 'status']);
        });

        Schema::table('orders', function (Blueprint $t) {
            $t->unsignedBigInteger('duty_minor')->default(0);
            $t->unsignedInteger('duty_bps')->default(0);
            $t->unsignedSmallInteger('eta_minutes')->nullable();
            $t->string('cancel_reason', 200)->nullable();
            $t->foreignId('placed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('payment_id')->nullable()->constrained()->nullOnDelete();
        });

        Schema::create('table_cart_lines', function (Blueprint $t) {
            $t->id();
            $t->ulid('public_id')->unique();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('dining_table_id')->constrained()->cascadeOnDelete();
            $t->string('diner_key', 64);
            $t->string('diner_name', 80)->nullable();
            $t->string('item_public_id', 30);
            $t->unsignedInteger('qty');
            $t->json('choices')->nullable();
            $t->string('note', 200)->nullable();
            $t->timestamps();
            $t->index(['tenant_id', 'dining_table_id']);
        });

        Schema::create('service_requests', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('dining_table_id')->constrained()->cascadeOnDelete();
            $t->string('type', 12);                   // call_server | bill
            $t->string('status', 8)->default('open'); // open | done
            $t->foreignId('handled_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->index(['tenant_id', 'status']);
        });

        Schema::create('expenses', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->string('description', 160);
            $t->string('category', 40);
            $t->unsignedBigInteger('amount_minor');
            $t->date('spent_on');
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->timestamps();
            $t->index(['tenant_id', 'spent_on']);
        });

        Schema::create('stock_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->string('name', 80);
            $t->string('unit', 20);
            $t->decimal('quantity', 10, 2)->default(0);
            $t->decimal('par_level', 10, 2)->default(0);
            $t->timestamps();
            $t->index('tenant_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_items');
        Schema::dropIfExists('expenses');
        Schema::dropIfExists('service_requests');
        Schema::dropIfExists('table_cart_lines');
        Schema::table('orders', function (Blueprint $t) {
            $t->dropConstrainedForeignId('payment_id');
            $t->dropConstrainedForeignId('placed_by_user_id');
            $t->dropColumn(['duty_minor', 'duty_bps', 'eta_minutes', 'cancel_reason']);
        });
        Schema::dropIfExists('payments');
        Schema::table('table_sessions', fn (Blueprint $t) => $t->dropColumn('public_id'));
        Schema::table('menu_items', fn (Blueprint $t) => $t->dropColumn(['calories', 'prep_minutes']));
        Schema::table('dining_tables', fn (Blueprint $t) => $t->dropColumn('area'));
    }
};
