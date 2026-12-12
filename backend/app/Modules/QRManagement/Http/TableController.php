<?php

namespace App\Modules\QRManagement\Http;

use App\Http\Controllers\Controller;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\QRManagement\QrTokenService;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TableController extends Controller
{
    public function index(): JsonResponse
    {
        $tables = DiningTable::orderBy('name')->get();

        return response()->json(['data' => $tables->map(fn ($t) => $this->payload($t))]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:40', Rule::unique('dining_tables', 'name')
                ->where('tenant_id', app(TenantContext::class)->requireId())],
            'capacity' => ['nullable', 'integer', 'min:1', 'max:100'],
            'area' => ['nullable', 'string', 'max:40'],
        ]);

        $table = DiningTable::create($data);

        return response()->json(['data' => $this->payload($table)], 201);
    }

    public function update(Request $request, int $table): JsonResponse
    {
        $table = DiningTable::query()->findOrFail($table);
        $table->update($request->validate([
            'capacity' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:100'],
            'area' => ['sometimes', 'nullable', 'string', 'max:40'],
            'is_active' => ['sometimes', 'boolean'],
        ]));

        return response()->json(['data' => $this->payload($table)]);
    }

    /** Issues or rotates the table's QR. The raw token is returned only in this response. */
    public function issueQr(int $table, QrTokenService $qr): JsonResponse
    {
        $table = DiningTable::query()->findOrFail($table);
        $raw = $qr->issue($table);

        return response()->json([
            'data' => $this->payload($table->refresh()),
            'qr_token' => $raw,
            'qr_url' => $this->customerUrl($raw),
            'note' => 'Shown once. Print the QR now; rotating or revoking invalidates it.',
        ], 201);
    }

    public function revokeQr(int $table, QrTokenService $qr): JsonResponse
    {
        $table = DiningTable::query()->findOrFail($table);
        $qr->revoke($table);

        return response()->json(['data' => $this->payload($table->refresh())]);
    }

    private function customerUrl(string $raw): string
    {
        return rtrim(config('dineflow.customer_url'), '/').'/t/'.$raw;
    }

    /** @return array<string, mixed> */
    private function payload(DiningTable $t): array
    {
        return [
            'id' => $t->id,
            'name' => $t->name,
            'capacity' => $t->capacity,
            'area' => $t->area,
            'is_active' => $t->is_active,
            'has_active_qr' => $t->qr_token_hash !== null,
            'qr_issued_at' => $t->qr_issued_at?->toIso8601String(),
        ];
    }
}
