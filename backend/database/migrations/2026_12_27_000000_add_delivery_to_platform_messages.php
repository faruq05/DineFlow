<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Delivery updates from WhatsApp's webhook: the provider's message id and longer status words (delivered, read). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('platform_messages', function (Blueprint $table) {
            $table->string('status', 12)->change();
            $table->string('provider_message_id', 190)->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('platform_messages', function (Blueprint $table) {
            $table->dropColumn('provider_message_id');
        });
    }
};
