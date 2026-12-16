<?php

namespace App\Modules\Assistant;

/**
 * The few dishes worth sending with a message, so most replies need no search round: the ones the
 * guest's words match, then the ones just talked about, or a small spread across categories when the
 * message names nothing. Never the whole menu.
 */
final class MenuContext
{
    private const LIMIT = 8;

    /**
     * @param  list<array<string, mixed>>  $dishes
     * @param  array<string, mixed>  $memory
     * @return array{categories: list<string>, dishes: list<array<string, mixed>>}
     */
    public static function for(array $dishes, string $message, array $memory, string $currency): array
    {
        $open = array_values(array_filter($dishes, fn ($d) => $d['available'] && ! self::unwanted($d, $memory)));
        $found = MenuSearch::search($open, mb_substr($message, 0, 200));
        $picked = $found['match'] === 'all' ? [] : array_slice($found['hits'], 0, 6);

        // "Any offers?" or "what's popular?" names no dish, so bring the ones the data marks.
        if (preg_match('/special|offer|discount|deal|popular|best|recommend|অফার|ছাড়|স্পেশাল|জনপ্রিয়/iu', $message) === 1) {
            $picked = [...array_slice(array_values(array_filter($open, fn ($d) => $d['special'] || $d['offer'] || $d['popular'] || $d['recommended'])), 0, 6), ...$picked];
        }

        $recent = array_column($memory['suggested'] ?? [], 'id');
        $byId = array_column($dishes, null, 'id');
        foreach (array_slice(array_reverse($recent), 0, 3) as $id) {
            if (isset($byId[$id])) {
                $picked[] = $byId[$id];
            }
        }
        if (count($picked) < 4) {
            // One not yet suggested from each category.
            $seen = [];
            foreach ($open as $d) {
                if (! isset($seen[$d['category']]) && ! in_array($d['id'], $recent, true)) {
                    $seen[$d['category']] = true;
                    $picked[] = $d;
                }
            }
        }
        $picked = array_slice(array_values(array_column($picked, null, 'id')), 0, self::LIMIT);

        return [
            'categories' => array_values(array_unique(array_column($dishes, 'category'))),
            'dishes' => array_map(fn ($d) => self::brief($d, $currency), $picked),
        ];
    }

    /** @return array<string, mixed> */
    private static function brief(array $d, string $currency): array
    {
        $out = ['id' => $d['id'], 'name' => $d['name'], 'category' => $d['category'], 'price' => $currency.' '.number_format($d['price'] / 100, 2)];
        if ($d['description'] !== '') {
            $out['description'] = mb_substr($d['description'], 0, 160);
        }
        foreach (['tags' => $d['tags'], 'allergens' => $d['allergens'], 'prep_minutes' => $d['prep_minutes']] as $key => $value) {
            if ($value !== null && $value !== []) {
                $out[$key] = $value;
            }
        }
        $out += self::marks($d, $currency);
        if (! $d['available']) {
            $out['available'] = false;
        }
        if ($d['options'] !== []) {
            $out['options'] = array_map(fn ($o) => ['id' => $o['id'], 'label' => $o['label'], 'min' => $o['min'], 'choices' => array_map(fn ($c) => ['id' => $c['id'], 'label' => $c['label']], $o['choices'])], $d['options']);
        }

        return $out;
    }

    /**
     * What the restaurant has recorded or the sales show; a mark that is absent is not true.
     *
     * @return array<string, mixed>
     */
    public static function marks(array $d, string $currency): array
    {
        return array_filter([
            'popular' => $d['popular'], 'chef_pick' => $d['recommended'], 'todays_special' => $d['special'],
            'offer' => $d['offer'] ? $d['offer']['percent'].'% off, was '.$currency.' '.number_format($d['was'] / 100, 2) : null,
            'ingredients' => $d['ingredients'], 'spice_level' => $d['spice_level'], 'dietary' => $d['dietary'],
            'includes' => array_map(fn ($x) => $x['qty'].' × '.$x['name'], $d['includes']),
            'selling_point' => $d['selling_point'],
        ], fn ($v) => $v !== null && $v !== false && $v !== []);
    }

    /** A dish the guest turned down, or one made with something they said they do not like. */
    private static function unwanted(array $d, array $memory): bool
    {
        if (in_array($d['id'], $memory['rejected'] ?? [], true)) {
            return true;
        }
        $words = MenuSearch::words($d['name'].' '.$d['description'].' '.implode(' ', $d['tags']));

        return array_intersect($words, array_merge(...array_map(fn ($x) => MenuSearch::words($x), $memory['dislikes'] ?? []) ?: [[]])) !== [];
    }
}
