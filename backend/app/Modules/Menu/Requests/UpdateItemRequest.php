<?php

namespace App\Modules\Menu\Requests;

class UpdateItemRequest extends StoreItemRequest
{
    public function rules(): array
    {
        $rules = parent::rules();
        foreach ($rules as $key => $r) {
            // Only top-level fields become optional. A sent option must still be complete.
            if (! str_contains($key, '.')) {
                $rules[$key] = array_merge(['sometimes'], array_diff($r, ['required']));
            }
        }

        return $rules;
    }
}
