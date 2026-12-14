<?php

namespace App\Modules\Assistant;

/** Finds which real dishes a text names. A name inside a longer one ("Biryani" in "Chicken Biryani") is not counted twice. */
final class DishMentions
{
    /**
     * @param  list<array<string, mixed>>  $dishes
     * @return list<array<string, mixed>> in the order they appear in the text
     */
    public static function in(string $text, array $dishes): array
    {
        $names = [];
        foreach ($dishes as $d) {
            foreach (array_filter([$d['name'], $d['name_bn'] ?? null]) as $name) {
                $names[] = [mb_strtolower($name), $d];
            }
        }
        usort($names, fn ($a, $b) => mb_strlen($b[0]) <=> mb_strlen($a[0]));

        $left = mb_strtolower($text);
        $found = [];
        foreach ($names as [$name, $dish]) {
            while (($at = mb_strpos($left, $name)) !== false) {
                $found[$dish['id']] ??= [$at, $dish];
                // Blank it out, keeping positions, so a shorter name cannot match inside it.
                $left = mb_substr($left, 0, $at).str_repeat('·', mb_strlen($name)).mb_substr($left, $at + mb_strlen($name));
            }
        }
        usort($found, fn ($a, $b) => $a[0] <=> $b[0]);

        return array_map(fn ($f) => $f[1], $found);
    }

    /** The text with every dish name taken out, so words inside a name ("Fresh Lime Soda") are not read as claims. */
    public static function without(string $text, array $dishes): string
    {
        $names = array_filter(array_merge(array_column($dishes, 'name'), array_column($dishes, 'name_bn')));
        usort($names, fn ($a, $b) => mb_strlen($b) <=> mb_strlen($a));

        return str_ireplace($names, ' ', $text);
    }
}
