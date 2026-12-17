<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Platform\Audit;
use App\Modules\Platform\Models\PlatformRole;
use App\Modules\Platform\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** DineFlow staff accounts and roles. Passwords are generated here, shown once, and never logged. */
class AccessController extends Controller
{
    public function permissions(): JsonResponse
    {
        $groups = [];
        foreach (Permissions::catalog() as $group => $items) {
            $groups[] = ['group' => $group, 'items' => collect($items)->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values()];
        }

        return response()->json(['data' => $groups]);
    }

    public function roles(): JsonResponse
    {
        $roles = PlatformRole::query()->withCount('users')->orderByDesc('is_system')->orderBy('name')->get();

        return response()->json(['data' => $roles->map(fn (PlatformRole $r) => $this->roleRow($r))]);
    }

    public function storeRole(Request $request): JsonResponse
    {
        $data = $this->validateRole($request);
        $role = PlatformRole::query()->create($data + ['is_system' => false]);
        Audit::record($request, 'role_created', null, ['role' => $role->name, 'permissions' => $role->permissions]);

        return response()->json(['data' => $this->roleRow($role->loadCount('users'))], 201);
    }

    public function updateRole(Request $request, string $role): JsonResponse
    {
        $model = PlatformRole::query()->findOrFail($role);
        abort_if($model->is_system, 422, 'The Super admin role cannot be changed.');
        $data = $this->validateRole($request, $model);
        $before = (array) $model->permissions;
        $permissions = (array) $data['permissions'];
        $model->update($data);
        // Staff on this role pick up the new permissions on their next request; revoking is immediate.
        Audit::record($request, 'role_updated', null, ['role' => $model->name, 'added' => array_values(array_diff($permissions, $before)), 'removed' => array_values(array_diff($before, $permissions))]);

        return response()->json(['data' => $this->roleRow($model->loadCount('users'))]);
    }

    public function destroyRole(Request $request, string $role): JsonResponse
    {
        $model = PlatformRole::query()->withCount('users')->findOrFail($role);
        abort_if($model->is_system, 422, 'The Super admin role cannot be removed.');
        abort_if($model->users_count > 0, 422, 'Move the staff on this role to another role first.');
        $model->delete();
        Audit::record($request, 'role_deleted', null, ['role' => $model->name]);

        return response()->json(['message' => 'Role removed.']);
    }

    public function admins(): JsonResponse
    {
        $admins = $this->admins_query()->with([])->orderBy('name')->get();
        $roles = PlatformRole::query()->get()->keyBy('id');

        return response()->json(['data' => $admins->map(fn (User $u) => $this->adminRow($u, $roles->get($u->platform_role_id)))]);
    }

    public function storeAdmin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email:rfc', 'max:190', Rule::unique('users', 'email')],
            'role_id' => ['required', 'integer', Rule::exists('platform_roles', 'id')],
        ]);
        $password = Str::password(16);
        $user = new User(['name' => $data['name'], 'email' => strtolower($data['email']), 'password' => $password]);
        $user->tenant_id = null;
        $user->role = 'platform_admin';
        $user->platform_role_id = $data['role_id'];
        $user->save();
        Audit::record($request, 'admin_created', null, ['email' => $user->email, 'role_id' => $data['role_id']]);

        return response()->json(['data' => $this->adminRow($user, PlatformRole::query()->find($user->platform_role_id)), 'password' => $password], 201);
    }

    public function updateAdmin(Request $request, string $admin): JsonResponse
    {
        $user = $this->findAdmin($admin);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'role_id' => ['sometimes', 'integer', Rule::exists('platform_roles', 'id')],
        ]);
        if (isset($data['role_id']) && $data['role_id'] !== $user->platform_role_id) {
            abort_if($user->id === $request->user()->id, 422, 'You cannot change your own role.');
            $this->guardLastSuper($user);
        }
        $before = ['name' => $user->name, 'role_id' => $user->platform_role_id];
        $user->name = $data['name'] ?? $user->name;
        $user->platform_role_id = $data['role_id'] ?? $user->platform_role_id;
        $user->save();
        Audit::record($request, 'admin_updated', null, ['email' => $user->email, 'from' => $before, 'to' => ['name' => $user->name, 'role_id' => $user->platform_role_id]]);

        return response()->json(['data' => $this->adminRow($user, PlatformRole::query()->find($user->platform_role_id))]);
    }

    public function disable(Request $request, string $admin): JsonResponse
    {
        $user = $this->findAdmin($admin);
        abort_if($user->id === $request->user()->id, 422, 'You cannot disable your own account.');
        $this->guardLastSuper($user);
        $user->platform_disabled_at = now();
        $user->save();
        $user->tokens()->delete(); // signed out everywhere, now
        Audit::record($request, 'admin_disabled', null, ['email' => $user->email]);

        return response()->json(['data' => $this->adminRow($user, PlatformRole::query()->find($user->platform_role_id))]);
    }

    public function enable(Request $request, string $admin): JsonResponse
    {
        $user = $this->findAdmin($admin);
        $user->platform_disabled_at = null;
        $user->save();
        Audit::record($request, 'admin_enabled', null, ['email' => $user->email]);

        return response()->json(['data' => $this->adminRow($user, PlatformRole::query()->find($user->platform_role_id))]);
    }

    public function resetPassword(Request $request, string $admin): JsonResponse
    {
        $user = $this->findAdmin($admin);
        $password = Str::password(16);
        $user->password = $password;
        $user->save();
        $user->tokens()->delete();
        Audit::record($request, 'admin_password_reset', null, ['email' => $user->email]);

        return response()->json(['password' => $password]);
    }

    /** @return array<string, mixed> */
    private function validateRole(Request $request, ?PlatformRole $role = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:60', Rule::unique('platform_roles', 'name')->ignore($role?->id)],
            'description' => ['nullable', 'string', 'max:200'],
            'permissions' => ['required', 'array'],
            'permissions.*' => ['string', Rule::in(Permissions::all())],
        ]);
    }

    private function admins_query()
    {
        return User::query()->whereNull('tenant_id')->where('role', 'platform_admin');
    }

    private function findAdmin(string $id): User
    {
        return $this->admins_query()->findOrFail($id);
    }

    /** The platform must always keep one active super admin. */
    private function guardLastSuper(User $user): void
    {
        $super = PlatformRole::superAdmin();
        if ($user->platform_role_id !== $super->id || $user->platform_disabled_at !== null) {
            return;
        }
        $others = $this->admins_query()->where('platform_role_id', $super->id)->whereNull('platform_disabled_at')->where('id', '!=', $user->id)->count();
        if ($others === 0) {
            throw ValidationException::withMessages(['admin' => ['The platform needs at least one active super admin.']]);
        }
    }

    /** @return array<string, mixed> */
    private function roleRow(PlatformRole $r): array
    {
        return ['id' => $r->id, 'name' => $r->name, 'description' => $r->description, 'is_system' => $r->is_system,
            'permissions' => $r->effective(), 'staff' => $r->users_count ?? $r->users()->count()];
    }

    /** @return array<string, mixed> */
    private function adminRow(User $u, ?PlatformRole $role): array
    {
        return ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role_id' => $u->platform_role_id, 'role' => $role?->name,
            'disabled' => $u->platform_disabled_at !== null, 'created_at' => $u->created_at?->toIso8601String()];
    }
}
