<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A combo is a dish with its own price that is made of other dishes: [{item_id, qty}].
        Schema::table('menu_items', fn (Blueprint $t) => $t->json('combo_items')->nullable());
        // The bill as it stood when the table was settled.
        Schema::table('table_sessions', fn (Blueprint $t) => $t->json('bill_snapshot')->nullable());
    }

    public function down(): void
    {
        Schema::table('menu_items', fn (Blueprint $t) => $t->dropColumn('combo_items'));
        Schema::table('table_sessions', fn (Blueprint $t) => $t->dropColumn('bill_snapshot'));
    }
};
