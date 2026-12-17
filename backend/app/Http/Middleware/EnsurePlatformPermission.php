<?php

namespace App\Http\Middleware;

use App\Modules\Platform\Models\PlatformRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Use as `platform.can:payments.view`. Fails closed: no role, a disabled account or a missing permission is a 403. */
class EnsurePlatformPermission
{
    public function handle(Request $request, Closure $next, string ...$needed): Response
    {
        $user = $request->user();
        $role = $user?->platform_disabled_at === null && $user?->platform_role_id ? PlatformRole::query()->find($user->platform_role_id) : null;
        abort_unless($role && array_intersect($needed, $role->effective()) !== [], 403, 'Not allowed for your role.');

        return $next($request);
    }
}
