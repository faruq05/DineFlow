<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // DineFlow staff roles. Platform data: no tenant owns these rows.
        Schema::create('platform_roles', function (Blueprint $table) {
            $table->id();
            $table->string('name', 60)->unique();
            $table->string('description', 200)->nullable();
            $table->json('permissions');
            $table->boolean('is_system')->default(false); // the Super admin role: all permissions, not editable
            $table->timestamps();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('platform_role_id')->nullable()->constrained('platform_roles')->restrictOnDelete();
            $table->timestamp('platform_disabled_at')->nullable();
        });

        // Every platform admin that exists today keeps full access.
        $roleId = DB::table('platform_roles')->insertGetId([
            'name' => 'Super admin', 'description' => 'Full access to everything, including staff and roles.',
            'permissions' => json_encode([]), 'is_system' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('users')->whereNull('tenant_id')->where('role', 'platform_admin')->update(['platform_role_id' => $roleId]);
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->dropConstrainedForeignId('platform_role_id'));
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('platform_disabled_at'));
        Schema::dropIfExists('platform_roles');
    }
};
