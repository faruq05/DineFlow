<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A guest is one phone at one table, identified by a server-issued token (stored hashed).
 * Cart lines belong to a guest. A verified phone is recorded on the guest after OTP.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('table_guests', function (Blueprint $t) {
            $t->id();
            $t->ulid('public_id')->unique();
            $t->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $t->foreignId('dining_table_id')->constrained()->cascadeOnDelete();
            $t->char('token_hash', 64)->unique();
            $t->string('verified_phone', 20)->nullable();
            $t->timestamp('verified_at')->nullable();
            $t->timestamp('last_seen_at')->nullable();
            $t->timestamps();
            $t->index(['tenant_id', 'dining_table_id']);
        });

        Schema::table('table_cart_lines', function (Blueprint $t) {
            // Lines added before guests existed have no owner, so nobody can edit them; they expire after 3 hours.
            $t->foreignId('guest_id')->nullable()->after('dining_table_id')->constrained('table_guests')->cascadeOnDelete();
            $t->index(['tenant_id', 'dining_table_id', 'guest_id']);
            $t->string('diner_key', 64)->nullable()->change(); // superseded by guest_id
        });
    }

    public function down(): void
    {
        Schema::table('table_cart_lines', function (Blueprint $t) {
            $t->dropIndex(['tenant_id', 'dining_table_id', 'guest_id']);
            $t->dropConstrainedForeignId('guest_id');
            $t->string('diner_key', 64)->nullable(false)->change();
        });
        Schema::dropIfExists('table_guests');
    }
};
