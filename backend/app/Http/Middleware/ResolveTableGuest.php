<?php

namespace App\Http\Middleware;

use App\Modules\Ordering\Guests\GuestTokens;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Cart and ordering routes need the guest token sent in X-Guest-Token. It must belong to the
 * table in the QR path. Missing or foreign tokens get 401, so the browser can ask for a new one.
 */
class ResolveTableGuest
{
    public function __construct(private GuestTokens $guests) {}

    public function handle(Request $request, Closure $next): Response
    {
        $table = $request->attributes->get('diningTable');
        $guest = $this->guests->resolve($request->header('X-Guest-Token'), $table);
        abort_if($guest === null, 401, 'Please scan the table QR code again.');

        $request->attributes->set('tableGuest', $guest);

        return $next($request);
    }
}
