<?php

use App\Modules\Platform\Models\PlatformRole;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        // Any platform admin without a staff role (created before roles existed) becomes a Super admin. Safe to run again.
        $superId = PlatformRole::superAdmin()->id;
        DB::table('users')->whereNull('tenant_id')->where('role', 'platform_admin')->whereNull('platform_role_id')
            ->update(['platform_role_id' => $superId]);
    }

    public function down(): void
    {
        // Nothing to undo: removing roles would lock staff out.
    }
};
