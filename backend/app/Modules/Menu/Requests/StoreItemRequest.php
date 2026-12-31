<?php

namespace App\Modules\Menu\Requests;

use App\Modules\Menu\DishOptions;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreItemRequest extends TenantFormRequest
{
    public function rules(): array
    {
        return [
            'menu_category_id' => ['required', Rule::exists('menu_categories', 'id')->where('tenant_id', $this->tenantId())],
            'name_en' => ['required', 'string', 'max:120'],
            'name_bn' => ['nullable', 'string', 'max:120'],
            'description_en' => ['nullable', 'string', 'max:1000'],
            'description_bn' => ['nullable', 'string', 'max:1000'],
            'price_minor' => ['required', 'integer', 'min:0', 'max:100000000'], // minor units (poisha)
            'emoji' => ['nullable', 'string', 'max:16'],
            'tags' => ['sometimes', 'array', 'max:10'],
            'tags.*' => ['string', 'max:30'],
            'options' => ['sometimes', 'array', 'max:10'],
            'options.*.id' => ['required', 'string', 'max:40', 'distinct'],
            'options.*.label' => ['required', 'string', 'max:60'],
            'options.*.required' => ['sometimes', 'boolean'], // older clients; min/max replace it
            'options.*.min' => ['sometimes', 'integer', 'min:0', 'max:20'],
            'options.*.max' => ['nullable', 'integer', 'min:1', 'max:20'],
            'options.*.price_mode' => ['sometimes', 'in:add,base'],
            'options.*.enabled' => ['sometimes', 'boolean'],
            'options.*.choices.*.enabled' => ['sometimes', 'boolean'],
            'allergens' => ['sometimes', 'array', 'max:30'],
            'allergens.*' => ['string', 'distinct', Rule::in(array_column(app(TenantContext::class)->get()->allergens(), 'id'))],
            'options.*.choices' => ['required', 'array', 'min:1', 'max:20'],
            'options.*.choices.*.id' => ['required', 'string', 'max:40'],
            'options.*.choices.*.label' => ['required', 'string', 'max:60'],
            'options.*.choices.*.price_minor' => ['required', 'integer', 'min:0', 'max:10000000'],
            'calories' => ['nullable', 'integer', 'min:0', 'max:10000'],
            'prep_minutes' => ['nullable', 'integer', 'min:1', 'max:240'],
            'is_available' => ['sometimes', 'boolean'],
            'combo_items' => ['sometimes', 'array', 'max:10'],
            'combo_items.*.item_id' => ['required', 'integer', 'distinct'],
            'combo_items.*.qty' => ['required', 'integer', 'min:1', 'max:10'],
            'ingredients' => ['sometimes', 'array', 'max:30'],
            'ingredients.*' => ['string', 'max:40'],
            'spice_level' => ['nullable', 'in:none,mild,medium,hot'],
            'dietary' => ['sometimes', 'array', 'max:6'],
            'dietary.*' => ['distinct', 'in:vegetarian,vegan,halal,gluten-free,dairy-free,nut-free'],
            'selling_point' => ['nullable', 'string', 'max:200'],
            'is_recommended' => ['sometimes', 'boolean'],
            'popularity' => ['nullable', 'in:yes,no'],
            'allergens_checked' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
            'image' => ['sometimes', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ];
    }

    /** @return list<Closure(Validator): void> rules that look at a whole option group */
    public function after(): array
    {
        return [function (Validator $validator) {
            $groups = $this->input('options');
            if (! is_array($groups) || $validator->errors()->isNotEmpty()) {
                return;
            }
            $sizeGroups = 0;
            $ids = [];
            foreach (DishOptions::normalise($groups) as $i => $g) {
                $fail = fn (string $message) => $validator->errors()->add("options.$i", "{$g['label']}: $message");
                if ($g['max'] !== null && $g['max'] < $g['min']) {
                    $fail('the most a guest can pick is less than the least.');
                }
                if ($g['min'] > count($g['choices'])) {
                    $fail('it asks for more picks than it has choices.');
                }
                if ($g['price_mode'] === 'base' && (++$sizeGroups > 1 || $g['min'] !== 1 || $g['max'] !== 1)) {
                    $fail('only one group can set the price, and guests pick exactly one from it.');
                }
                $choiceIds = array_column($g['choices'], 'id');
                if (count(array_unique($choiceIds)) !== count($choiceIds) || in_array($g['id'], $ids, true)) {
                    $fail('two entries share an id.');
                }
                $ids[] = $g['id'];
            }
        }];
    }
}
