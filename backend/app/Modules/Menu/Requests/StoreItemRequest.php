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
            'is_available' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
            'image' => ['sometimes', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ];
    }
}
