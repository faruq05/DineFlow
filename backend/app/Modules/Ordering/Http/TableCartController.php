<?php

namespace App\Modules\Ordering\Http;

use App\Http\Controllers\Controller;
use App\Modules\Menu\Models\MenuItem;
use App\Modules\Ordering\BillCalculator;
use App\Modules\Ordering\CartPricer;
use App\Modules\Ordering\Guests\TableGuest;
use App\Modules\Ordering\Models\CartLine;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * One cart per table, shared by everyone who scanned its QR. Each line belongs to the guest
 * who added it (X-Guest-Token). Only that guest may change it; everyone sees who added what.
 */
class TableCartController extends Controller
{
    private const STALE_HOURS = 3;

    public function __construct(private TenantContext $context, private CartPricer $pricer) {}

    public function index(Request $request): JsonResponse
    {
        return $this->payload($request);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'item_id' => ['required', 'string', 'max:30'],
            'qty' => ['required', 'integer', 'min:1', 'max:20'],
            'choices' => ['sometimes', 'array'],
            'choices.*' => ['array'],
            'choices.*.*' => ['string', 'max:40'],
            'note' => ['nullable', 'string', 'max:200'],
            'name' => ['nullable', 'string', 'max:80'],
        ]);
        $this->pricer->price([$data]); // rejects unknown dishes and choices

        $table = $this->table($request);
        $guest = $this->guest($request);
        $choices = $data['choices'] ?? [];
        ksort($choices);
        $note = $data['note'] ?? null;

        $same = CartLine::query()->where('dining_table_id', $table)->where('guest_id', $guest->id)
            ->where('item_public_id', $data['item_id'])->get()
            ->first(fn (CartLine $l) => $l->note === $note && ($l->choices ?? []) == $choices);

        if ($same) {
            $same->update(['qty' => min(20, $same->qty + $data['qty'])]);
        } else {
            abort_if(CartLine::query()->where('dining_table_id', $table)->count() >= 30, 422, 'The table cart is full.');
            CartLine::create([
                'dining_table_id' => $table,
                'guest_id' => $guest->id,
                'diner_name' => $data['name'] ?? null,
                'item_public_id' => $data['item_id'],
                'qty' => $data['qty'],
                'choices' => $choices,
                'note' => $note,
            ]);
        }

        return $this->payload($request, 201);
    }

    public function update(Request $request, string $token, string $line): JsonResponse
    {
        $data = $request->validate(['qty' => ['required', 'integer', 'min:0', 'max:20']]);
        $model = CartLine::query()->where('dining_table_id', $this->table($request))->where('public_id', $line)->firstOrFail();
        abort_unless($model->guest_id === $this->guest($request)->id, 403, 'This item was added by another guest, so only they can change it.');
        $data['qty'] === 0 ? $model->delete() : $model->update(['qty' => $data['qty']]);

        return $this->payload($request);
    }

    private function table(Request $request): int
    {
        return $request->attributes->get('diningTable')->id;
    }

    private function guest(Request $request): TableGuest
    {
        return $request->attributes->get('tableGuest');
    }

    private function payload(Request $request, int $status = 200): JsonResponse
    {
        $table = $this->table($request);
        $guest = $this->guest($request);
        $guest->forceFill(['last_seen_at' => now()])->saveQuietly();
        CartLine::query()->where('dining_table_id', $table)->where('updated_at', '<', now()->subHours(self::STALE_HOURS))->delete();
        $lines = CartLine::query()->where('dining_table_id', $table)->orderBy('id')->get();
        $items = MenuItem::query()->whereIn('public_id', $lines->pluck('item_public_id'))->get()->keyBy('public_id');

        $subtotal = 0;
        $out = $lines->map(function (CartLine $l) use ($items, $guest, &$subtotal) {
            try {
                $priced = $this->pricer->price([['item_id' => $l->item_public_id, 'qty' => $l->qty, 'choices' => $l->choices ?? []]])[0];
            } catch (ValidationException) {
                $priced = null; // sold out or changed since it was added
            }
            if ($priced) {
                $subtotal += $priced['unit'] * $l->qty;
            }

            return [
                'id' => $l->public_id,
                'item_id' => $l->item_public_id,
                'name' => $items->get($l->item_public_id)?->name_en ?? 'Removed dish',
                'qty' => $l->qty,
                'unit_price' => $priced['unit'] ?? 0,
                'available' => $priced !== null,
                'choices' => (object) ($l->choices ?? []),
                'labels' => array_column($priced['choices'] ?? [], 'label'),
                'note' => $l->note,
                'by' => $l->diner_name,
                'mine' => $l->guest_id === $guest->id,
            ];
        });
        $tenant = $this->context->get();

        return response()->json([
            'lines' => $out->values(),
            'diners' => $lines->pluck('guest_id')->push($guest->id)->unique()->count(),
            'totals' => BillCalculator::totals($subtotal, $tenant->currency, $tenant->charges()),
        ], $status);
    }
}
