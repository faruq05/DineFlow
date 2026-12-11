<?php

namespace App\Support\Tenancy;

use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Scopes every query to the current tenant and fills tenant_id on create.
 * With no tenant in context, queries return nothing (fail closed).
 */
trait BelongsToTenant
{
    public static function bootBelongsToTenant(): void
    {
        static::addGlobalScope('tenant', function (Builder $query) {
            $id = app(TenantContext::class)->id();
            $column = $query->getModel()->qualifyColumn('tenant_id');
            $id === null ? $query->whereRaw('1 = 0') : $query->where($column, $id);
        });

        static::creating(function ($model) {
            // Context always wins over any client-provided value.
            $model->tenant_id = app(TenantContext::class)->requireId();
        });
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }
}
