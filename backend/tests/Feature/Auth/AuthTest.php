<?php

use App\Models\User;
use App\Modules\Tenancy\Models\Tenant;

function signupPayload(array $overrides = []): array
{
    return array_merge([
        'restaurant_name' => 'The Urban Plate',
        'name' => 'Omor',
        'email' => 'owner'.uniqid().'@example.test',
        'password' => 'correct-horse-9',
    ], $overrides);
}

it('signs up a restaurant with an owner and returns a token', function () {
    $res = $this->postJson('/api/v1/auth/signup', signupPayload())->assertCreated();

    expect($res->json('token'))->toBeString()
        ->and($res->json('user.role'))->toBe('owner')
        ->and($res->json('restaurant.slug'))->toBe('the-urban-plate')
        ->and($res->json('restaurant.currency'))->toBe('BDT');

    $user = User::where('email', $res->json('user.email'))->firstOrFail();
    expect($user->tenant_id)->not->toBeNull()
        ->and($user->password)->not->toBe('correct-horse-9');
});

it('ignores client-supplied role and tenant during signup', function () {
    $other = Tenant::factory()->create();
    $res = $this->postJson('/api/v1/auth/signup', signupPayload([
        'role' => 'platform_admin',
        'tenant_id' => $other->id,
    ]))->assertCreated();

    $user = User::where('email', $res->json('user.email'))->firstOrFail();
    expect($user->role)->toBe('owner')
        ->and($user->tenant_id)->not->toBe($other->id);
});

it('rejects duplicate email and weak password', function () {
    $payload = signupPayload();
    $this->postJson('/api/v1/auth/signup', $payload)->assertCreated();

    $this->postJson('/api/v1/auth/signup', $payload)->assertUnprocessable()->assertJsonValidationErrors('email');
    $this->postJson('/api/v1/auth/signup', signupPayload(['password' => 'short']))
        ->assertUnprocessable()->assertJsonValidationErrors('password');
});

it('logs in with correct credentials only', function () {
    $payload = signupPayload();
    $this->postJson('/api/v1/auth/signup', $payload)->assertCreated();

    $this->postJson('/api/v1/auth/login', ['email' => $payload['email'], 'password' => 'wrong-password'])
        ->assertUnprocessable()->assertJsonValidationErrors('email');

    $this->postJson('/api/v1/auth/login', ['email' => $payload['email'], 'password' => $payload['password']])
        ->assertOk()->assertJsonStructure(['token', 'user', 'restaurant']);
});

it('requires a token for protected routes and revokes it on logout', function () {
    $this->getJson('/api/v1/me')->assertUnauthorized();

    $token = $this->postJson('/api/v1/auth/signup', signupPayload())->json('token');
    $auth = ['Authorization' => "Bearer $token"];

    $this->getJson('/api/v1/me', $auth)->assertOk()->assertJsonPath('restaurant.name', 'The Urban Plate');

    $this->postJson('/api/v1/auth/logout', [], $auth)->assertOk();
    app('auth')->forgetGuards();
    $this->withHeaders($auth)->getJson('/api/v1/me')->assertUnauthorized();
});

it('dashboard returns only the caller restaurant (cross-tenant leak test)', function () {
    $a = $this->postJson('/api/v1/auth/signup', signupPayload(['restaurant_name' => 'Alpha Grill']))->json();
    $b = $this->postJson('/api/v1/auth/signup', signupPayload(['restaurant_name' => 'Beta Kitchen']))->json();

    $this->getJson('/api/v1/dashboard/restaurant', ['Authorization' => 'Bearer '.$a['token']])
        ->assertOk()->assertJsonPath('restaurant.slug', 'alpha-grill');
    // Test client reuses one app; reset the cached guard user so request B authenticates as B.
    app('auth')->forgetGuards();
    $this->getJson('/api/v1/dashboard/restaurant', ['Authorization' => 'Bearer '.$b['token']])
        ->assertOk()->assertJsonPath('restaurant.slug', 'beta-kitchen');
});
