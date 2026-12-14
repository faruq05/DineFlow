<?php

namespace App\Modules\Ordering\Http;

use App\Http\Controllers\Controller;
use App\Modules\Ordering\Models\OrderReview;
use App\Modules\Ordering\OrderPayload;
use Illuminate\Http\JsonResponse;

/** What guests thought, with who they were and what they ate. Owner only: it carries phone numbers. */
class ReviewController extends Controller
{
    public function index(): JsonResponse
    {
        $reviews = OrderReview::query()->with(['order.items', 'order.statusLogs', 'order.review'])->latest('id')->limit(500)->get();

        return response()->json(['data' => $reviews->map(fn (OrderReview $r) => [
            'rating' => $r->rating,
            'comment' => $r->comment,
            'at' => $r->created_at?->toIso8601String(),
            'order' => OrderPayload::of($r->order, staff: true),
        ])->values()]);
    }
}
