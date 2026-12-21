<?php

namespace App\Modules\Menu\Http;

use App\Http\Controllers\Controller;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\Menu\Models\MenuOffer;
use App\Support\Tenancy\TenantContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Owner only: today's special and dish discounts, each with a start and an end in restaurant time. */
class OfferController extends Controller
{
    public function __construct(private TenantContext $context) {}

    public function index(): JsonResponse
    {
        $offers = MenuOffer::query()->with('item')->where('ends_at', '>', now()->subDays(30))->orderByDesc('starts_at')->orderByDesc('id')->limit(100)->get();

        return response()->json(['data' => [
            'offers' => $offers->map(fn (MenuOffer $o) => $this->payload($o))->values(),
            'dishes' => MenuItem::query()->orderBy('name_en')->get(['id', 'name_en', 'price_minor'])->toArray(),
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'menu_item_id' => ['required', 'integer', Rule::exists('menu_items', 'id')->where('tenant_id', $this->context->requireId())],
            'label' => ['nullable', 'string', 'max:80'],
            'percent_off' => ['required', 'integer', 'min:0', 'max:90'],
            'is_special' => ['required', 'boolean'],
            'starts_at' => ['required', 'date_format:Y-m-d\TH:i'],
            'ends_at' => ['required', 'date_format:Y-m-d\TH:i', 'after:starts_at'],
        ]);
        if ($data['percent_off'] === 0 && ! $data['is_special']) {
            throw ValidationException::withMessages(['percent_off' => ['Give a discount, or mark it as today\'s special.']]);
        }
        $zone = $this->context->get()->timezone;
        foreach (['starts_at', 'ends_at'] as $key) {
            $data[$key] = CarbonImmutable::createFromFormat('Y-m-d\TH:i', $data[$key], $zone)->utc();
        }

        return response()->json(['data' => $this->payload(MenuOffer::create($data))], 201);
    }

    public function destroy(int $offer): JsonResponse
    {
        MenuOffer::query()->findOrFail($offer)->delete();

        return response()->json(null, 204);
    }

    /** @return array<string, mixed> */
    private function payload(MenuOffer $o): array
    {
        $zone = $this->context->get()->timezone;

        return [
            'id' => $o->id, 'menu_item_id' => $o->menu_item_id, 'dish' => $o->item?->name_en, 'price_minor' => $o->item?->price_minor,
            'label' => $o->label, 'percent_off' => $o->percent_off, 'is_special' => $o->is_special,
            'starts_at' => $o->starts_at->setTimezone($zone)->format('Y-m-d H:i'), 'ends_at' => $o->ends_at->setTimezone($zone)->format('Y-m-d H:i'),
            'state' => $o->ends_at <= now() ? 'ended' : ($o->starts_at > now() ? 'upcoming' : 'running'),
        ];
    }
}
