<?php

namespace App\Modules\QRManagement\Http;

use App\Http\Controllers\Controller;
use App\Modules\QRManagement\QrTokenService;
use Illuminate\Http\JsonResponse;

/** Public: a diner scans the QR. Returns only what the menu page needs, never internal ids. */
class PublicTableController extends Controller
{
    public function show(string $token, QrTokenService $qr): JsonResponse
    {
        $table = $qr->resolve($token);
        abort_if($table === null, 404, 'This QR code is not active.');

        $restaurant = $table->tenant;

        return response()->json([
            'table' => ['name' => $table->name],
            'restaurant' => ['name' => $restaurant->name, 'currency' => $restaurant->currency, 'locale' => $restaurant->locale],
        ]);
    }
}
