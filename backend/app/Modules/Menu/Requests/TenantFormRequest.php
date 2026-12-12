<?php

namespace App\Modules\Menu\Requests;

use App\Support\Tenancy\TenantContext;
use Illuminate\Foundation\Http\FormRequest;

/** Base for menu requests. Tenant ids in rules come from context, never client input. */
abstract class TenantFormRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // role is enforced by middleware; tenant by route scope
    }

    protected function tenantId(): int
    {
        return app(TenantContext::class)->requireId();
    }
}
