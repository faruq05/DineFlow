<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Whether guests may pay online. Off for every restaurant until DineFlow turns it on.
        Schema::table('tenants', fn (Blueprint $table) => $table->boolean('online_payments_enabled')->default(false));
    }

    public function down(): void
    {
        Schema::table('tenants', fn (Blueprint $table) => $table->dropColumn('online_payments_enabled'));
    }
};
