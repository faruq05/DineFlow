<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Whether guests must confirm their phone with a one-time code before ordering. Off until DineFlow turns it on.
        Schema::table('tenants', fn (Blueprint $table) => $table->boolean('otp_enabled')->default(false));
    }

    public function down(): void
    {
        Schema::table('tenants', fn (Blueprint $table) => $table->dropColumn('otp_enabled'));
    }
};
