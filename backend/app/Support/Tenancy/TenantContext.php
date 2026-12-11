<?php

namespace App\Support\Tenancy;

use App\Modules\Tenancy\Models\Tenant;
use RuntimeException;

/** Holds the tenant for the current request/job. Set only from server-trusted sources. */
class TenantContext
{
    private ?Tenant $tenant = null;

    public function set(?Tenant $tenant): void
    {
        $this->tenant = $tenant;
    }

    public function get(): ?Tenant
    {
        return $this->tenant;
    }

    public function id(): ?int
    {
        return $this->tenant?->id;
    }

    public function requireId(): int
    {
        return $this->id() ?? throw new RuntimeException('No tenant in context.');
    }

    /** Run a callback as another tenant, then restore. */
    public function runAs(?Tenant $tenant, callable $callback): mixed
    {
        $previous = $this->tenant;
        $this->tenant = $tenant;
        try {
            return $callback();
        } finally {
            $this->tenant = $previous;
        }
    }
}
