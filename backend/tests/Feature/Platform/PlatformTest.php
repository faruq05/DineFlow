<?php

use App\Models\User;
use App\Modules\Platform\Models\PlatformRole;

function signupOwner(string $restaurant): array
{
    $res = test()->postJson('/api/v1/auth/signup', [
        'restaurant_name' => $restaurant, 'name' => 'Owner', 'email' => 'p'.uniqid().'@example.test', 'password' => 'correct-horse-9',
    ])->assertCreated();

    return ['Authorization' => 'Bearer '.$res->json('token')];
}

function bearer(string $role): array
{
    $user = User::factory()->make();
    $user->tenant_id = null;
    $user->role = $role;
    $user->platform_role_id = $role === 'platform_admin' ? PlatformRole::superAdmin()->id : null;
    $user->save();

    return ['Authorization' => 'Bearer '.$user->createToken('t')->plainTextToken];
}

it('lists every restaurant with counts for a platform admin', function () {
    $owner = signupOwner('Alpha Grill');
    signupOwner('Beta Kitchen');
    $this->postJson('/api/v1/dashboard/tables', ['name' => 'T1'], $owner)->assertCreated();

    $this->getJson('/api/v1/platform/restaurants', bearer('platform_admin'))->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('data.0.name', 'Alpha Grill')
        ->assertJsonPath('data.0.tables', 1)
        ->assertJsonPath('data.0.staff', 1)
        ->assertJsonPath('data.1.tables', 0);
});

it('refuses everyone else, including a tenant-less account with another role', function () {
    $owner = signupOwner('Alpha Grill');
    $this->getJson('/api/v1/platform/restaurants', $owner)->assertForbidden();
    $this->getJson('/api/v1/platform/restaurants', bearer('owner'))->assertForbidden();
    $this->getJson('/api/v1/platform/restaurants')->assertUnauthorized();
    // And the platform admin has no way into a restaurant's dashboard.
    $this->getJson('/api/v1/dashboard/orders', bearer('platform_admin'))->assertForbidden();
});

it('creates an admin only from the command line', function () {
    $this->artisan('dineflow:make-admin', ['email' => 'root@example.test'])->assertSuccessful();
    $user = User::where('email', 'root@example.test')->sole();
    expect($user->tenant_id)->toBeNull()->and($user->role)->toBe('platform_admin');
    $this->artisan('dineflow:make-admin', ['email' => 'root@example.test'])->assertFailed();
});
