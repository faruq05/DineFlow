<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('assistant_usage', function (Blueprint $table) {
            // True when the provider sent no token counts and the numbers were estimated from the text.
            $table->boolean('tokens_estimated')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('assistant_usage', function (Blueprint $table) {
            $table->dropColumn('tokens_estimated');
        });
    }
};
