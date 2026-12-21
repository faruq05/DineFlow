<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // What a restaurant can tell guests and the AI waiter about a dish. All optional.
        Schema::table('menu_items', function (Blueprint $t) {
            $t->json('ingredients')->nullable();
            $t->string('spice_level', 8)->nullable();          // none | mild | medium | hot
            $t->json('dietary')->nullable();                   // vegetarian, vegan, halal, gluten-free, ...
            $t->string('selling_point', 200)->nullable();
            $t->boolean('is_recommended')->default(false);
            $t->string('popularity', 3)->nullable();           // null = from sales | yes | no
            $t->boolean('allergens_checked')->default(false);
        });
        Schema::create('menu_offers', function (Blueprint $t) {
            $t->id();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('menu_item_id')->constrained()->cascadeOnDelete();
            $t->string('label', 80)->nullable();
            $t->unsignedSmallInteger('percent_off')->default(0);
            $t->boolean('is_special')->default(false);         // today's special
            $t->timestamp('starts_at');
            $t->timestamp('ends_at');
            $t->timestamps();
            $t->index(['tenant_id', 'ends_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('menu_offers');
        Schema::table('menu_items', fn (Blueprint $t) => $t->dropColumn(['ingredients', 'spice_level', 'dietary', 'selling_point', 'is_recommended', 'popularity', 'allergens_checked']));
    }
};
