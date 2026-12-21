<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\PlatformFinance\ProfitLoss;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Profit and loss for a period. Read only: nothing here changes a record. */
class ProfitLossController extends Controller
{
    private const MAX_DAYS = 740;

    public function show(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date']]);
        $today = CarbonImmutable::now('Asia/Dhaka');
        $from = CarbonImmutable::parse($data['from'] ?? $today->startOfMonth()->toDateString())->toDateString();
        $to = CarbonImmutable::parse($data['to'] ?? $today->toDateString())->toDateString();
        abort_if($to < $from, 422, 'The end date is before the start date.');
        abort_if(CarbonImmutable::parse($from)->diffInDays(CarbonImmutable::parse($to)) > self::MAX_DAYS, 422, 'Choose a period of two years or less.');

        return response()->json(['data' => (new ProfitLoss)->report($from, $to)]);
    }

    /** The records behind one line of the report, so every figure can be traced to what produced it. */
    public function records(Request $request): JsonResponse
    {
        $data = $request->validate([
            'line' => ['required', Rule::in(ProfitLoss::LINES)],
            'from' => ['required', 'date'],
            'to' => ['required', 'date'],
        ]);
        abort_if($data['to'] < $data['from'], 422, 'The end date is before the start date.');
        abort_if(CarbonImmutable::parse($data['from'])->diffInDays(CarbonImmutable::parse($data['to'])) > self::MAX_DAYS, 422, 'Choose a period of two years or less.');

        return response()->json(['data' => (new ProfitLoss)->records($data['line'], $data['from'], $data['to'])]);
    }
}
