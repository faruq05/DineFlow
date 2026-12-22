<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Per-dish kitchen progress. Each counter is cumulative: units that have reached that stage, so
 * served <= ready <= preparing <= qty always holds. Existing orders are filled in from their order status.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->unsignedInteger('preparing_qty')->default(0);
            $table->unsignedInteger('ready_qty')->default(0);
            $table->unsignedInteger('served_qty')->default(0);
        });
        DB::statement("UPDATE order_items SET preparing_qty = qty, ready_qty = qty, served_qty = qty FROM orders WHERE orders.id = order_items.order_id AND orders.status IN ('Served', 'Completed')");
        DB::statement("UPDATE order_items SET preparing_qty = qty, ready_qty = qty FROM orders WHERE orders.id = order_items.order_id AND orders.status = 'Ready'");
        DB::statement("UPDATE order_items SET preparing_qty = qty FROM orders WHERE orders.id = order_items.order_id AND orders.status = 'Preparing'");
    }

    public function down(): void
    {
        Schema::table('order_items', fn (Blueprint $table) => $table->dropColumn(['preparing_qty', 'ready_qty', 'served_qty']));
    }
};
