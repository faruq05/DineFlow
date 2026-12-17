<?php

namespace App\Modules\Assistant;

use Illuminate\Support\Facades\Validator;

/**
 * What the waiter remembers within one conversation. The model may only ask for these changes;
 * every field, value and dish id is checked here before anything is stored.
 */
final class Memory
{
    private const MAX = 10;

    private const LISTS = ['likes', 'dislikes', 'diet', 'allergies'];

    private const RULES = [
        'add_likes' => ['sometimes', 'array', 'max:5'], 'add_likes.*' => ['string', 'max:40'],
        'add_dislikes' => ['sometimes', 'array', 'max:5'], 'add_dislikes.*' => ['string', 'max:40'],
        'remove_likes' => ['sometimes', 'array', 'max:5'], 'remove_likes.*' => ['string', 'max:40'],
        'remove_dislikes' => ['sometimes', 'array', 'max:5'], 'remove_dislikes.*' => ['string', 'max:40'],
        'add_diet' => ['sometimes', 'array', 'max:5'], 'add_diet.*' => ['string', 'max:40'],
        'add_allergies' => ['sometimes', 'array', 'max:5'], 'add_allergies.*' => ['string', 'max:40'],
        'spice' => ['sometimes', 'in:none,mild,medium,hot'],
        'mood' => ['sometimes', 'in:happy,neutral,frustrated,sad,rushed'],
        'rejected_item_ids' => ['sometimes', 'array', 'max:8'], 'rejected_item_ids.*' => ['string', 'max:30'],
        'open_question' => ['sometimes', 'nullable', 'string', 'max:160'],
    ];

    /** @return array<string, mixed> */
    public static function blank(): array
    {
        return ['likes' => [], 'dislikes' => [], 'diet' => [], 'allergies' => [], 'spice' => null, 'mood' => null, 'open_question' => null, 'rejected' => [], 'suggested' => [], 'language' => null, 'turn' => 0];
    }

    /**
     * @param  array<string, mixed>|null  $memory
     * @param  array<string, mixed>  $change
     * @param  list<string>  $dishIds  ids of this restaurant's dishes
     * @return array<string, mixed>|null the new memory, or null when the change is not acceptable
     */
    public static function apply(?array $memory, array $change, array $dishIds): ?array
    {
        $allowed = array_filter(array_keys(self::RULES), fn ($k) => ! str_contains($k, '.'));
        if (array_diff(array_keys($change), $allowed) !== [] || Validator::make($change, self::RULES)->fails()) {
            return null;
        }
        $rejected = $change['rejected_item_ids'] ?? [];
        if (array_diff($rejected, $dishIds) !== []) {
            return null;
        }
        $m = ($memory ?? []) + self::blank();
        foreach (self::LISTS as $list) {
            $add = self::clean($change["add_$list"] ?? []);
            $m[$list] = array_values(array_diff($m[$list], self::clean($change["remove_$list"] ?? [])));
            $m[$list] = array_slice(array_values(array_unique([...$m[$list], ...$add])), -self::MAX);
        }
        // A change of mind: what is liked now is no longer disliked, and the other way round.
        $m['dislikes'] = array_values(array_diff($m['dislikes'], self::clean($change['add_likes'] ?? [])));
        $m['likes'] = array_values(array_diff($m['likes'], self::clean($change['add_dislikes'] ?? [])));
        foreach (['spice', 'mood'] as $key) {
            if (isset($change[$key])) {
                $m[$key] = $change[$key];
            }
        }
        if (array_key_exists('open_question', $change)) {
            $m['open_question'] = self::clean([(string) $change['open_question']], 160)[0] ?? null;
        }
        $m['rejected'] = array_slice(array_values(array_unique([...$m['rejected'], ...$rejected])), -20);

        return $m;
    }

    /**
     * Records which dishes were just shown or named, newest first.
     *
     * @param  array<string, mixed>|null  $memory
     * @param  list<string>  $ids
     * @return array<string, mixed>
     */
    public static function suggested(?array $memory, array $ids): array
    {
        $m = ($memory ?? []) + self::blank();
        $new = array_map(fn ($id) => ['id' => $id, 'turn' => $m['turn']], array_values(array_unique($ids)));
        $older = array_filter($m['suggested'], fn ($s) => ! in_array($s['id'], $ids, true));
        $m['suggested'] = array_slice([...$new, ...$older], 0, 12);

        return $m;
    }

    /** @param list<mixed> $values @return list<string> */
    private static function clean(array $values, int $max = 40): array
    {
        return array_values(array_filter(array_map(function ($v) use ($max) {
            // Plain words only: no line breaks or markup that could pass for instructions.
            $v = preg_replace('/[^\p{L}\p{M}\p{N} \'&\/-]+/u', ' ', (string) $v) ?? '';

            return mb_strtolower(mb_substr(trim(preg_replace('/\s+/u', ' ', $v) ?? ''), 0, $max));
        }, $values)));
    }
}
