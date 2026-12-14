<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The guest's browser tab the chat belongs to: closing the tab leaves it behind.
        Schema::table('assistant_conversations', fn (Blueprint $t) => $t->string('client_session', 40)->nullable());
    }

    public function down(): void
    {
        Schema::table('assistant_conversations', fn (Blueprint $t) => $t->dropColumn('client_session'));
    }
};
