<?php

namespace App\Modules\Ordering\Http;

use App\Http\Controllers\Controller;
use App\Modules\Ordering\Guests\GuestTokens;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** A phone opens the table's QR page and gets its own guest token. Public, but only per table. */
class GuestController extends Controller
{
    public function store(Request $request, GuestTokens $guests): JsonResponse
    {
        $table = $request->attributes->get('diningTable');

        return response()->json(['guest_token' => $guests->issue($table)['token']], 201);
    }
}
