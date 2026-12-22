<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Monitoring;
use Illuminate\Http\JsonResponse;

/** System health for DineFlow staff. */
class MonitoringController extends Controller
{
    public function index(Monitoring $monitoring): JsonResponse
    {
        return response()->json(['data' => [
            'checked_at' => now()->toIso8601String(),
            'checks' => $monitoring->checks(),
            'readiness' => $monitoring->readiness(),
            'errors' => $monitoring->errors(),
        ]]);
    }
}
