<?php

namespace App\Modules\Assistant;

use App\Modules\Assistant\Models\AssistantConfig;
use App\Modules\Assistant\Models\AssistantConfigVersion;

/**
 * A restaurant's choices for its AI waiter. Every value here maps to one written prompt sentence in
 * ai-service/src/prompt. Safety behaviour (ask when unclear, confirm cart changes, no invented facts)
 * is not configurable.
 */
final class Settings
{
    public const DEFAULTS = [
        'enabled' => true, 'name' => 'Chef AI', 'greeting' => '', 'preset' => 'friendly', 'tone' => 'friendly', 'length' => 'concise',
        'greeting_style' => 'warm', 'language' => 'auto', 'empathy' => 'standard', 'recommendations' => 'balanced', 'upsell' => 'gentle',
        'custom_instructions' => '', 'announcements' => '', 'policies' => '', 'announcements_bn' => '', 'policies_bn' => '', 'popular_top' => 3, 'popular_min_orders' => 30,
    ];

    public const INSTRUCTIONS_MAX = 1500;

    public const ABOUT_MAX = 300;

    public const OPTIONS = [
        'preset' => ['friendly', 'professional', 'concierge', 'casual', 'traditional', 'custom'],
        'tone' => ['friendly', 'professional', 'casual'],
        'length' => ['concise', 'balanced', 'detailed'],
        'greeting_style' => ['warm', 'professional', 'casual'],
        'language' => ['auto', 'restaurant'],
        'empathy' => ['standard', 'high'],
        'recommendations' => ['conservative', 'balanced', 'proactive'],
        'upsell' => ['off', 'gentle', 'active'],
    ];

    /** What picking a preset sets; the owner can then change any of it. */
    public const PRESETS = [
        'friendly' => ['tone' => 'friendly', 'length' => 'concise', 'greeting_style' => 'warm', 'empathy' => 'standard', 'recommendations' => 'balanced', 'upsell' => 'gentle'],
        'professional' => ['tone' => 'professional', 'length' => 'concise', 'greeting_style' => 'professional', 'empathy' => 'standard', 'recommendations' => 'conservative', 'upsell' => 'off'],
        'concierge' => ['tone' => 'professional', 'length' => 'balanced', 'greeting_style' => 'warm', 'empathy' => 'high', 'recommendations' => 'balanced', 'upsell' => 'gentle'],
        'casual' => ['tone' => 'casual', 'length' => 'concise', 'greeting_style' => 'casual', 'empathy' => 'standard', 'recommendations' => 'proactive', 'upsell' => 'active'],
        'traditional' => ['tone' => 'friendly', 'length' => 'balanced', 'greeting_style' => 'warm', 'empathy' => 'high', 'recommendations' => 'balanced', 'upsell' => 'gentle'],
        'custom' => [],
    ];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        $rules = [
            'enabled' => ['required', 'boolean'],
            'name' => ['required', 'string', 'max:40'],
            'greeting' => ['present', 'nullable', 'string', 'max:200'],
            'custom_instructions' => ['present', 'nullable', 'string', 'max:'.self::INSTRUCTIONS_MAX],
            'announcements' => ['sometimes', 'nullable', 'string', 'max:'.self::ABOUT_MAX],
            'policies' => ['sometimes', 'nullable', 'string', 'max:'.self::ABOUT_MAX],
            'announcements_bn' => ['sometimes', 'nullable', 'string', 'max:'.self::ABOUT_MAX],
            'policies_bn' => ['sometimes', 'nullable', 'string', 'max:'.self::ABOUT_MAX],
            'popular_top' => ['sometimes', 'integer', 'min:1', 'max:10'],
            'popular_min_orders' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ];
        foreach (self::OPTIONS as $key => $values) {
            $rules[$key] = ['required', 'in:'.implode(',', $values)];
        }

        return $rules;
    }

    /** @param array<string, mixed>|null $stored @return array<string, mixed> */
    public static function fill(?array $stored): array
    {
        $out = array_merge(self::DEFAULTS, array_intersect_key($stored ?? [], self::DEFAULTS));
        $out['greeting'] = (string) $out['greeting'];
        $out['custom_instructions'] = (string) $out['custom_instructions'];
        $out['announcements'] = (string) $out['announcements'];
        $out['policies'] = (string) $out['policies'];
        $out['announcements_bn'] = (string) $out['announcements_bn'];
        $out['policies_bn'] = (string) $out['policies_bn'];
        $out['popular_top'] = (int) $out['popular_top'];
        $out['popular_min_orders'] = (int) $out['popular_min_orders'];
        $out['enabled'] = (bool) $out['enabled'];

        return $out;
    }

    /** What guests get. Needs the tenant in context. @return array{config: array<string, mixed>, version: int|null} */
    public static function published(): array
    {
        $id = AssistantConfig::query()->value('published_version_id');
        $version = $id ? AssistantConfigVersion::query()->find($id) : null;

        return ['config' => self::fill($version?->config), 'version' => $version?->version];
    }

    /** What the playground can try before publishing. @return array<string, mixed> */
    public static function draft(): array
    {
        $row = AssistantConfig::query()->first();

        return $row?->draft !== null ? self::fill($row->draft) : self::published()['config'];
    }
}
