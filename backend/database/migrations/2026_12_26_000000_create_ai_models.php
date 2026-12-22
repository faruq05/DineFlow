<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The platform's model registry. Platform data only: keys are kept in platform_credentials, never here. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_models', function (Blueprint $table) {
            $table->id();
            $table->string('name', 80);
            $table->string('kind', 12); // gemini | groq | openai | compatible
            $table->string('model', 120);
            $table->string('base_url', 300)->nullable();
            $table->string('role', 10); // primary | fallback | strong
            $table->unsignedSmallInteger('priority')->default(1);
            $table->unsignedInteger('timeout_ms')->nullable();
            $table->boolean('enabled')->default(true);
            $table->timestamps();
            $table->index(['enabled', 'role', 'priority']);
        });
        // Platform instructions are longer than other settings.
        Schema::table('platform_settings', function (Blueprint $table) {
            $table->text('value')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_models');
    }
};
