<?php

use App\Models\User;
use App\Modules\Platform\Models\PlatformAuditLog;
use App\Modules\Platform\Models\PlatformRole;

// Reuses platformAdmin / platformHeaders / generatedPassword from PlatformAdminTest.

function staffWith(array $permissions, string $email = 'staff@dineflow.test'): array
{
    $role = PlatformRole::query()->create(['name' => 'R'.uniqid(), 'permissions' => $permissions, 'is_system' => false]);
    $user = new User(['name' => 'Staff', 'email' => $email, 'password' => generatedPassword()]);
    $user->tenant_id = null;
    $user->role = 'platform_admin';
    $user->platform_role_id = $role->id;
    $user->save();
    $token = test()->postJson('/api/v1/platform/auth/login', ['email' => $email, 'password' => generatedPassword()])->assertOk()->json('token');

    return ['Authorization' => 'Bearer '.$token];
}

it('lets a role see only what its permissions allow', function () {
    $h = staffWith(['restaurants.view']);
    $this->getJson('/api/v1/platform/restaurants', $h)->assertOk();
    $this->getJson('/api/v1/platform/overview', $h)->assertForbidden();
    $this->getJson('/api/v1/platform/activity', $h)->assertForbidden();
    $this->getJson('/api/v1/platform/roles', $h)->assertForbidden();
    $this->postJson('/api/v1/platform/restaurants', ['name' => 'X'], $h)->assertForbidden();
    $this->getJson('/api/v1/platform/me', $h)->assertOk()->assertJsonPath('user.permissions', ['restaurants.view']);
});

it('gives the super admin every permission and a staff member with no role nothing', function () {
    $h = platformHeaders();
    $perms = $this->getJson('/api/v1/platform/me', $h)->assertOk()->json('user.permissions');
    expect($perms)->toContain('admins.manage', 'payments.refund')->and($this->getJson('/api/v1/platform/overview', $h)->status())->toBe(200);

    $user = new User(['name' => 'No role', 'email' => 'none@dineflow.test', 'password' => generatedPassword()]);
    $user->tenant_id = null;
    $user->role = 'platform_admin';
    $user->save();
    $token = $this->postJson('/api/v1/platform/auth/login', ['email' => 'none@dineflow.test', 'password' => generatedPassword()])->json('token');
    $this->getJson('/api/v1/platform/overview', ['Authorization' => 'Bearer '.$token])->assertForbidden();
});

it('creates, edits and deletes roles, validates permissions and audits changes', function () {
    $h = platformHeaders();
    $this->postJson('/api/v1/platform/roles', ['name' => 'Bad', 'permissions' => ['nope.nothing']], $h)->assertUnprocessable();
    $id = $this->postJson('/api/v1/platform/roles', ['name' => 'Finance', 'permissions' => ['finance.view', 'reports.view']], $h)->assertCreated()->json('data.id');
    $this->patchJson("/api/v1/platform/roles/$id", ['name' => 'Finance', 'permissions' => ['finance.view']], $h)->assertOk()->assertJsonPath('data.permissions', ['finance.view']);
    $this->postJson('/api/v1/platform/roles', ['name' => 'Finance', 'permissions' => []], $h)->assertUnprocessable();
    $super = PlatformRole::superAdmin();
    $this->patchJson("/api/v1/platform/roles/{$super->id}", ['name' => 'Super admin', 'permissions' => []], $h)->assertUnprocessable();
    $this->deleteJson("/api/v1/platform/roles/{$super->id}", [], $h)->assertUnprocessable();
    $this->deleteJson("/api/v1/platform/roles/$id", [], $h)->assertOk();
    expect(PlatformAuditLog::query()->whereIn('action', ['role_created', 'role_updated', 'role_deleted'])->count())->toBe(3);
});

it('creates staff with a one-time password, never stores it in the log, and refuses a role that is in use', function () {
    $h = platformHeaders();
    $role = $this->postJson('/api/v1/platform/roles', ['name' => 'Viewer', 'permissions' => ['overview.view']], $h)->json('data.id');
    $res = $this->postJson('/api/v1/platform/admins', ['name' => 'Ana', 'email' => 'ana@dineflow.test', 'role_id' => $role], $h)->assertCreated();
    $password = $res->json('password');
    expect($password)->toBeString()->and(strlen($password))->toBe(16);
    expect(json_encode(PlatformAuditLog::query()->get()->toArray()))->not->toContain($password);
    $this->postJson('/api/v1/platform/admins', ['name' => 'Dup', 'email' => 'ana@dineflow.test', 'role_id' => $role], $h)->assertUnprocessable();
    $this->deleteJson("/api/v1/platform/roles/$role", [], $h)->assertUnprocessable();

    $login = $this->postJson('/api/v1/platform/auth/login', ['email' => 'ana@dineflow.test', 'password' => $password])->assertOk()->json('token');
    $this->getJson('/api/v1/platform/overview', ['Authorization' => 'Bearer '.$login])->assertOk();
    $this->getJson('/api/v1/platform/admins', ['Authorization' => 'Bearer '.$login])->assertForbidden();
});

it('disables an account at once and keeps the last super admin and yourself safe', function () {
    $h = platformHeaders();
    $root = User::query()->where('email', 'root@dineflow.test')->sole();
    $this->postJson("/api/v1/platform/admins/{$root->id}/disable", [], $h)->assertUnprocessable();
    $this->patchJson("/api/v1/platform/admins/{$root->id}", ['role_id' => PlatformRole::query()->create(['name' => 'Low', 'permissions' => []])->id], $h)->assertUnprocessable();

    $staff = staffWith(['overview.view']);
    $sid = User::query()->where('email', 'staff@dineflow.test')->value('id');
    $this->getJson('/api/v1/platform/overview', $staff)->assertOk();
    $this->postJson("/api/v1/platform/admins/$sid/disable", [], $h)->assertOk()->assertJsonPath('data.disabled', true);
    $this->getJson('/api/v1/platform/overview', $staff)->assertUnauthorized(); // tokens deleted
    $this->postJson('/api/v1/platform/auth/login', ['email' => 'staff@dineflow.test', 'password' => generatedPassword()])->assertUnprocessable();
    $this->postJson("/api/v1/platform/admins/$sid/enable", [], $h)->assertOk()->assertJsonPath('data.disabled', false);
    $this->postJson('/api/v1/platform/auth/login', ['email' => 'staff@dineflow.test', 'password' => generatedPassword()])->assertOk();
});

it('keeps restaurant staff out of the access routes', function () {
    $owner = signupOwner('Alpha Grill');
    $this->getJson('/api/v1/platform/roles', $owner)->assertForbidden();
    $this->getJson('/api/v1/platform/admins', $owner)->assertForbidden();
});
