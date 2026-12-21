<?php

namespace App\Modules\PlatformFinance\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Catalog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Plans: price per interval, limits and features. Editing a plan never changes what existing subscribers are charged. */
class PlanController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'data' => DB::table('platform_plans')->orderBy('sort')->orderBy('id')->pluck('id')->map(fn ($id) => $this->row((int) $id))->all(),
            'catalog' => ['limits' => Catalog::limits(), 'features' => Catalog::features(), 'intervals' => array_keys(Catalog::intervals()), 'currency' => Billing::currency()],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $id = DB::transaction(function () use ($data) {
            $id = DB::table('platform_plans')->insertGetId([
                'code' => $data['code'], 'name' => $data['name'], 'description' => $data['description'] ?? null,
                'features' => json_encode(array_values($data['features'] ?? [])), 'is_active' => $data['is_active'] ?? true,
                'sort' => $data['sort'] ?? 0, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->saveChildren($id, $data);

            return $id;
        });
        Audit::record($request, 'plan_created', null, ['plan' => $data['name']]);

        return response()->json(['data' => $this->row($id)], 201);
    }

    public function update(Request $request, string $plan): JsonResponse
    {
        $id = (int) DB::table('platform_plans')->where('id', $plan)->value('id') ?: abort(404);
        $data = $this->validated($request, $id);
        DB::transaction(function () use ($id, $data) {
            DB::table('platform_plans')->where('id', $id)->update([
                'code' => $data['code'], 'name' => $data['name'], 'description' => $data['description'] ?? null,
                'features' => json_encode(array_values($data['features'] ?? [])), 'is_active' => $data['is_active'] ?? true,
                'sort' => $data['sort'] ?? 0, 'updated_at' => now(),
            ]);
            $this->saveChildren($id, $data);
        });
        Audit::record($request, 'plan_updated', null, ['plan' => $data['name']]);

        return response()->json(['data' => $this->row($id)]);
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, ?int $ignore = null): array
    {
        $intervals = array_keys(Catalog::intervals());
        $data = $request->validate([
            'code' => ['required', 'string', 'regex:/^[a-z0-9-]{2,40}$/', Rule::unique('platform_plans', 'code')->ignore($ignore)],
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:300'],
            'is_active' => ['sometimes', 'boolean'],
            'sort' => ['sometimes', 'integer', 'min:0', 'max:1000'],
            'features' => ['sometimes', 'array'],
            'features.*' => ['string', Rule::in(array_keys(Catalog::features()))],
            'prices' => ['required', 'array', 'min:1'],
            'prices.*' => ['nullable', 'integer', 'min:1', 'max:100000000000'],
            'limits' => ['sometimes', 'array'],
            'limits.*' => ['nullable', 'integer', 'min:0'],
        ]);
        foreach (array_keys($data['prices']) as $interval) {
            abort_unless(in_array($interval, $intervals, true), 422, "Unknown interval $interval.");
        }
        abort_if(count(array_filter($data['prices'])) === 0, 422, 'Set a price for at least one interval.');
        foreach (array_keys($data['limits'] ?? []) as $key) {
            abort_unless(array_key_exists($key, Catalog::limits()), 422, "Unknown limit $key.");
        }

        return $data;
    }

    /** @param  array<string, mixed>  $data */
    private function saveChildren(int $id, array $data): void
    {
        DB::table('platform_plan_prices')->where('plan_id', $id)->delete();
        foreach (array_filter($data['prices']) as $interval => $amount) {
            DB::table('platform_plan_prices')->insert(['plan_id' => $id, 'interval' => $interval, 'amount_minor' => $amount]);
        }
        DB::table('platform_plan_limits')->where('plan_id', $id)->delete();
        foreach ($data['limits'] ?? [] as $key => $value) {
            DB::table('platform_plan_limits')->insert(['plan_id' => $id, 'key' => $key, 'value' => $value]);
        }
    }

    /** @return array<string, mixed> */
    private function row(int $id): array
    {
        $plan = DB::table('platform_plans')->where('id', $id)->first();
        abort_if($plan === null, 404);

        return [
            'id' => (int) $plan->id, 'code' => $plan->code, 'name' => $plan->name, 'description' => $plan->description,
            'is_active' => (bool) $plan->is_active, 'sort' => (int) $plan->sort, 'features' => json_decode((string) $plan->features, true) ?? [],
            'prices' => DB::table('platform_plan_prices')->where('plan_id', $id)->pluck('amount_minor', 'interval')->map(fn ($v) => (int) $v)->all(),
            'limits' => DB::table('platform_plan_limits')->where('plan_id', $id)->pluck('value', 'key')->map(fn ($v) => $v === null ? null : (int) $v)->all(),
            'subscribers' => DB::table('platform_subscriptions')->where('plan_id', $id)->whereIn('status', Billing::LIVE)->count(),
        ];
    }
}
