<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Platform routes. Needs both marks of a platform admin (the role and no restaurant) and a token
 * that was issued for the platform. Restaurant staff can never reach these routes.
 */
class EnsurePlatformAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        abort_unless($user && $user->tenant_id === null && $user->role === 'platform_admin' && $user->platform_disabled_at === null && $user->tokenCan('platform'), 403, 'Not allowed for your role.');

        return $next($request);
    }
}
