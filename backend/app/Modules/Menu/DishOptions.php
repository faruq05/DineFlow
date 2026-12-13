<?php

namespace App\Modules\Menu;

/**
 * The option groups a restaurant puts on a dish: sizes (a choice sets the price) and
 * add-ons (a choice adds to it), with how many may be picked, each switchable on or off.
 *
 * @phpstan-type Choice array{id: string, label: string, price_minor: int, enabled: bool}
 * @phpstan-type Group array{id: string, label: string, min: int, max: int|null, price_mode: string, enabled: bool, choices: list<Choice>}
 */
final class DishOptions
{
    /**
     * Fills the defaults. Groups saved before min/max existed only say `required`.
     *
     * @param  array<int|string, array<string, mixed>>|null  $groups
     * @return list<Group>
     */
    public static function normalise(?array $groups): array
    {
        return array_values(array_map(function (array $g) {
            $legacy = ! array_key_exists('min', $g);
            $required = filter_var($g['required'] ?? false, FILTER_VALIDATE_BOOL);

            return [
                'id' => (string) $g['id'],
                'label' => (string) $g['label'],
                'min' => $legacy ? (int) $required : (int) $g['min'],
                'max' => $legacy ? ($required ? 1 : null) : (isset($g['max']) ? (int) $g['max'] : null),
                'price_mode' => ($g['price_mode'] ?? 'add') === 'base' ? 'base' : 'add',
                'enabled' => filter_var($g['enabled'] ?? true, FILTER_VALIDATE_BOOL),
                'choices' => array_values(array_map(fn (array $c) => [
                    'id' => (string) $c['id'],
                    'label' => (string) $c['label'],
                    'price_minor' => (int) $c['price_minor'],
                    'enabled' => filter_var($c['enabled'] ?? true, FILTER_VALIDATE_BOOL),
                ], $g['choices'])),
            ];
        }, $groups ?? []));
    }

    /**
     * What can be ordered right now: switched-off groups and choices are gone, and
     * a group never asks for more picks than it has left.
     *
     * @param  array<int|string, array<string, mixed>>|null  $groups
     * @return list<Group>
     */
    public static function available(?array $groups): array
    {
        $out = [];
        foreach (self::normalise($groups) as $g) {
            $g['choices'] = array_values(array_filter($g['choices'], fn (array $c) => $c['enabled']));
            if ($g['enabled'] && $g['choices'] !== []) {
                $g['min'] = min($g['min'], count($g['choices']));
                $out[] = $g;
            }
        }

        return $out;
    }
}
