<?php

namespace App\Modules\Assistant\Http;

use App\Http\Controllers\Controller;
use App\Modules\Assistant\AiEnvelope;
use App\Modules\Assistant\Tools;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Tool calls from the AI service. Signed (VerifyInternalAi) and scoped by the signed envelope. */
class InternalToolController extends Controller
{
    public function __construct(private TenantContext $context, private Tools $tools) {}

    public function run(Request $request, string $name): JsonResponse
    {
        if (! in_array($name, Tools::NAMES, true)) {
            return response()->json(['error' => 'not_found'], 404);
        }
        $scope = AiEnvelope::open($request->input('envelope'), $this->context);
        if ($scope === null) {
            return response()->json(['error' => 'not_allowed'], 403);
        }
        $args = $request->input('arguments');
        if (! is_array($args)) {
            return response()->json(['error' => 'invalid'], 422);
        }

        [$status, $body] = $this->tools->run($name, $args, $scope);

        return response()->json($body, $status);
    }
}
