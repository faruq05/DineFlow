<?php

namespace App\Modules\Menu\Requests;

class StoreCategoryRequest extends TenantFormRequest
{
    public function rules(): array
    {
        return [
            'name_en' => ['required', 'string', 'max:120'],
            'name_bn' => ['nullable', 'string', 'max:120'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }
}
