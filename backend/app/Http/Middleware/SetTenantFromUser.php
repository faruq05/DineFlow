<?php

namespace App\Http\Middleware;

use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Dashboard routes: tenant comes from the authenticated staff user, never from the request. */
class SetTenantFromUser
{
    public function __construct(private TenantContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        /** @var Tenant|null $tenant */
        $tenant = $request->user()?->tenant;
        abort_if($tenant === null, 403, 'No restaurant for this account.');
        abort_if($tenant->status !== 'active', 403, 'This restaurant has been suspended by DineFlow.');
        $this->context->set($tenant);

        return $next($request);
    }
}
