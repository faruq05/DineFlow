<?php

namespace App\Modules\Menu\Requests;

class UpdateCategoryRequest extends StoreCategoryRequest
{
    public function rules(): array
    {
        return array_map(fn ($r) => array_merge(['sometimes'], array_diff($r, ['required'])), parent::rules());
    }
}
