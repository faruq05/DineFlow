<?php

namespace App\Modules\Menu\Requests;

use Illuminate\Validation\Rule;

class StoreItemRequest extends TenantFormRequest
{
    public function rules(): array
    {
        return [
            'menu_category_id' => ['required', Rule::exists('menu_categories', 'id')->where('tenant_id', $this->tenantId())],
            'name_en' => ['required', 'string', 'max:120'],
            'name_bn' => ['nullable', 'string', 'max:120'],
            'description_en' => ['nullable', 'string', 'max:1000'],
            'price_minor' => ['required', 'integer', 'min:0', 'max:100000000'], // minor units (poisha)
            'emoji' => ['nullable', 'string', 'max:16'],
            'tags' => ['sometimes', 'array', 'max:10'],
            'tags.*' => ['string', 'max:30'],
            'options' => ['sometimes', 'array', 'max:10'],
            'options.*.id' => ['required', 'string', 'max:40', 'distinct'],
            'options.*.label' => ['required', 'string', 'max:60'],
            'options.*.required' => ['required', 'boolean'],
            'options.*.choices' => ['required', 'array', 'min:1', 'max:20'],
            'options.*.choices.*.id' => ['required', 'string', 'max:40'],
            'options.*.choices.*.label' => ['required', 'string', 'max:60'],
            'options.*.choices.*.price_minor' => ['required', 'integer', 'min:0', 'max:10000000'],
            'calories' => ['nullable', 'integer', 'min:0', 'max:10000'],
            'prep_minutes' => ['nullable', 'integer', 'min:1', 'max:240'],
            'is_available' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
            'image' => ['sometimes', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ];
    }
}
