<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('assistant_usage', function (Blueprint $t) {
            $t->unsignedInteger('ttft_ms')->nullable();     // until the guest saw the first checked sentence
            $t->unsignedInteger('provider_ms')->nullable(); // time spent waiting for the model
            $t->unsignedSmallInteger('model_calls')->default(0);
            $t->unsignedSmallInteger('timeouts')->default(0);
            $t->boolean('fallback')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('assistant_usage', fn (Blueprint $t) => $t->dropColumn(['ttft_ms', 'provider_ms', 'model_calls', 'timeouts', 'fallback']));
    }
};
