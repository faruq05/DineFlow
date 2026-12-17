<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Models\PlatformAuditLog;
use Illuminate\Http\JsonResponse;

/** What platform admins did, newest first. */
class ActivityController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(['data' => PlatformAuditLog::query()->latest('id')->limit(200)->get()->map(fn (PlatformAuditLog $l) => [
            'id' => $l->id,
            'at' => $l->created_at->toIso8601String(),
            'actor' => $l->actor_name,
            'action' => $l->action,
            'restaurant' => $l->restaurant_name,
            'meta' => $l->meta,
        ])->all()]);
    }
}
