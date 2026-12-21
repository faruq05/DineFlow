<?php

namespace App\Modules\Ordering;

use App\Modules\Ordering\Guests\TableGuest;
use App\Modules\Ordering\Models\CartLine;
use Illuminate\Validation\ValidationException;

/**
 * Adds a dish to the table cart for one guest. Used by the cart API and by the AI waiter's
 * add_to_cart tool, so both follow the same rules: server prices, enabled options, 30-line cap.
 */
class TableCartService
{
    public function __construct(private CartPricer $pricer) {}

    /**
     * @param  array{item_id: string, qty: int, choices?: array<string, list<string>>, note?: ?string, name?: ?string}  $data
     *
     * @throws ValidationException when the dish or a choice is not available, or the cart is full
     */
    public function add(int $tableId, TableGuest $guest, array $data): CartLine
    {
        $this->pricer->price([$data]); // rejects unknown dishes and choices

        $choices = $data['choices'] ?? [];
        ksort($choices);
        $note = $data['note'] ?? null;

        $same = CartLine::query()->where('dining_table_id', $tableId)->where('guest_id', $guest->id)
            ->where('item_public_id', $data['item_id'])->get()
            ->first(fn (CartLine $l) => $l->note === $note && ($l->choices ?? []) == $choices);

        if ($same) {
            $same->update(['qty' => min(20, $same->qty + $data['qty'])]);

            return $same;
        }

        if (CartLine::query()->where('dining_table_id', $tableId)->count() >= 30) {
            throw ValidationException::withMessages(['cart' => 'The table cart is full.']);
        }

        return CartLine::create([
            'dining_table_id' => $tableId,
            'guest_id' => $guest->id,
            'diner_name' => $data['name'] ?? null,
            'item_public_id' => $data['item_id'],
            'qty' => $data['qty'],
            'choices' => $choices,
            'note' => $note,
        ]);
    }
}
