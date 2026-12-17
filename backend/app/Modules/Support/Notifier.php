<?php

namespace App\Modules\Support;

use Illuminate\Support\Facades\DB;

/** Writes the notifications each side sees in its bell. Call it inside the same transaction as the change it announces. */
class Notifier
{
    /** For DineFlow staff. `$permission` limits who sees it: only staff holding it. */
    public static function platform(string $permission, string $kind, string $title, string $link, ?int $tenantId): void
    {
        DB::table('notifications')->insert([
            'audience' => 'platform', 'tenant_id' => $tenantId, 'permission' => $permission, 'kind' => $kind,
            'title' => mb_substr($title, 0, 160), 'link' => $link, 'created_at' => now(),
        ]);
    }

    /** For one restaurant's owner. */
    public static function restaurant(int $tenantId, string $kind, string $title, string $link): void
    {
        DB::table('notifications')->insert([
            'audience' => 'restaurant', 'tenant_id' => $tenantId, 'permission' => null, 'kind' => $kind,
            'title' => mb_substr($title, 0, 160), 'link' => $link, 'created_at' => now(),
        ]);
    }

    /** Next reference such as T-00012 or R-00004. Serialised so two requests never share one. */
    public static function number(string $table, string $prefix): string
    {
        DB::select('select pg_advisory_xact_lock(?)', [$table === 'support_tickets' ? 7002 : 7003]);

        return sprintf('%s-%05d', $prefix, DB::table($table)->count() + 1);
    }
}
