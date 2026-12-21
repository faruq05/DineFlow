<?php

namespace App\Modules\Platform\Models;

use App\Models\User;
use App\Modules\Platform\Permissions;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A set of permissions for DineFlow staff. The system role (Super admin) holds every permission. */
class PlatformRole extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return ['permissions' => 'array', 'is_system' => 'boolean'];
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class, 'platform_role_id');
    }

    public static function superAdmin(): self
    {
        return self::query()->firstOrCreate(['is_system' => true], [
            'name' => 'Super admin', 'description' => 'Full access to everything, including staff and roles.', 'permissions' => [],
        ]);
    }

    /** @return list<string> */
    public function effective(): array
    {
        return $this->is_system ? Permissions::all() : array_values(array_intersect($this->permissions ?? [], Permissions::all()));
    }
}
