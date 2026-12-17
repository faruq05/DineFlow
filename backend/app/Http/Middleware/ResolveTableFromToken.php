<?php

namespace App\Http\Middleware;

use App\Modules\QRManagement\QrTokenService;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Public diner routes: the QR token alone decides the tenant and table. */
class ResolveTableFromToken
{
    public function __construct(private QrTokenService $qr, private TenantContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        $table = $this->qr->resolve((string) $request->route('token'));
        abort_if($table === null, 404, 'This QR code is not active.');
        /** @var Tenant $tenant */
        $tenant = $table->tenant;
        abort_if($tenant->status !== 'active', 404, 'This restaurant is not taking orders right now.');

        $this->context->set($tenant);
        $request->attributes->set('diningTable', $table);

        return $next($request);
    }
}
