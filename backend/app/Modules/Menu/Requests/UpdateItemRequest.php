<?php

namespace App\Modules\Menu\Requests;

class UpdateItemRequest extends StoreItemRequest
{
    public function rules(): array
    {
        return array_map(fn ($r) => array_merge(['sometimes'], array_diff($r, ['required'])), parent::rules());
    }
}
