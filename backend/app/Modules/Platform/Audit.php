<?php

namespace App\Modules\Platform;

use App\Models\User;
use App\Modules\Platform\Models\PlatformAuditLog;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Http\Request;

/** Writes the platform admins' own activity log. Never put a secret in `meta`. */
class Audit
{
    /** @param  array<string, mixed>  $meta */
    public static function record(Request $request, string $action, ?Tenant $tenant = null, array $meta = [], ?User $actor = null): void
    {
        $actor ??= $request->user();
        PlatformAuditLog::create([
            'user_id' => $actor->id,
            'actor_name' => $actor->name,
            'action' => $action,
            'restaurant_id' => $tenant?->id,
            'restaurant_name' => $tenant?->name,
            'meta' => $meta ?: null,
            'ip' => $request->ip(),
        ]);
    }
}
