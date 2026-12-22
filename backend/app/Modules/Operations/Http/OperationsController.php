<?php

namespace App\Modules\Operations\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Operations\Models\Expense;
use App\Modules\Operations\Models\ServiceRequest;
use App\Modules\Operations\Models\StockItem;
use App\Modules\QRManagement\Models\DiningTable;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;

/** Table calls, staff accounts, expenses and stock. */
class OperationsController extends Controller
{
    public function requests(): JsonResponse
    {
        $rows = ServiceRequest::query()->where('status', 'open')->orderBy('id')->limit(100)->get();
        $names = DiningTable::query()->whereIn('id', $rows->pluck('dining_table_id'))->pluck('name', 'id');

        return response()->json(['data' => $rows->map(fn ($r) => [
            'id' => $r->id,
            'table_id' => $r->dining_table_id,
            'table' => $names[$r->dining_table_id] ?? '?',
            'type' => $r->type,
            'at' => $r->created_at->toIso8601String(),
        ])]);
    }

    public function completeRequest(Request $request, int $serviceRequest): JsonResponse
    {
        ServiceRequest::query()->findOrFail($serviceRequest)->update(['status' => 'done', 'handled_by' => $request->user()->id]);

        return response()->json(null, 204);
    }

    public function staff(TenantContext $context): JsonResponse
    {
        $users = User::query()->where('tenant_id', $context->requireId())->orderBy('id')->get();

        return response()->json(['data' => $users->map(fn ($u) => ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role' => $u->role, 'has_pin' => $u->pin_hash !== null])]);
    }

    public function addStaff(Request $request, TenantContext $context): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'password' => ['required', 'string', Password::min(10)],
            'role' => ['required', 'in:waiter,kitchen'],
        ]);
        $user = new User(['name' => $data['name'], 'email' => $data['email'], 'password' => Hash::make($data['password'])]);
        $user->tenant_id = $context->requireId(); // never from the request
        $user->role = $data['role'];
        $user->save();

        return response()->json(['data' => ['id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'role' => $user->role]], 201);
    }

    public function expenses(): JsonResponse
    {
        $rows = Expense::query()->latest('spent_on')->latest('id')->limit(200)->get();

        return response()->json(['data' => $rows->map(fn ($e) => $this->expense($e))]);
    }

    public function addExpense(Request $request): JsonResponse
    {
        $data = $request->validate([
            'description' => ['required', 'string', 'max:160'],
            'category' => ['required', 'string', 'max:40'],
            'amount_minor' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'spent_on' => ['required', 'date_format:Y-m-d'],
        ]);

        return response()->json(['data' => $this->expense(Expense::create($data + ['user_id' => $request->user()->id]))], 201);
    }

    public function deleteExpense(int $expense): JsonResponse
    {
        Expense::query()->findOrFail($expense)->delete();

        return response()->json(null, 204);
    }

    public function stock(): JsonResponse
    {
        return response()->json(['data' => StockItem::query()->orderBy('name')->get()->map(fn ($s) => $this->stockPayload($s))]);
    }

    public function addStock(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'unit' => ['required', 'string', 'max:20'],
            'quantity' => ['required', 'numeric', 'min:0', 'max:1000000'],
            'par_level' => ['required', 'numeric', 'min:0', 'max:1000000'],
        ]);

        return response()->json(['data' => $this->stockPayload(StockItem::create($data))], 201);
    }

    /** Any staff member may correct a count. */
    public function updateStock(Request $request, int $stock): JsonResponse
    {
        $item = StockItem::query()->findOrFail($stock);
        $item->update($request->validate(['quantity' => ['required', 'numeric', 'min:0', 'max:1000000']]));

        return response()->json(['data' => $this->stockPayload($item)]);
    }

    public function deleteStock(int $stock): JsonResponse
    {
        StockItem::query()->findOrFail($stock)->delete();

        return response()->json(null, 204);
    }

    /** @return array<string, mixed> */
    private function expense(Expense $e): array
    {
        return [
            'id' => $e->id,
            'description' => $e->description,
            'category' => $e->category,
            'amount_minor' => $e->amount_minor,
            'spent_on' => $e->spent_on->toDateString(),
        ];
    }

    /** @return array<string, mixed> */
    private function stockPayload(StockItem $s): array
    {
        return ['id' => $s->id, 'name' => $s->name, 'unit' => $s->unit, 'quantity' => (float) $s->quantity, 'par_level' => (float) $s->par_level];
    }
}
