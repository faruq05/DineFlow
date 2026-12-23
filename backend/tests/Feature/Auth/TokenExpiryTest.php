<?php

use App\Models\User;

it('ends an owner sign-in after 30 days, and on sign out', function () {
    $token = $this->postJson('/api/v1/auth/signup', [
        'restaurant_name' => 'Expiry House', 'name' => 'Owner', 'email' => 'owner@expiry.test', 'password' => 'long-enough-1',
    ])->assertCreated()->json('token');
    $auth = ['Authorization' => "Bearer $token"];

    $this->travel(29)->days();
    $this->getJson('/api/v1/dashboard/restaurant', $auth)->assertOk();
    $this->travel(2)->days();
    $this->getJson('/api/v1/dashboard/restaurant', $auth)->assertUnauthorized();
    $this->travelBack();

    $again = ['Authorization' => 'Bearer '.$this->postJson('/api/v1/auth/login', ['email' => 'owner@expiry.test', 'password' => 'long-enough-1'])->assertOk()->json('token')];
    $this->postJson('/api/v1/auth/logout', [], $again)->assertSuccessful();
    $this->getJson('/api/v1/dashboard/restaurant', $again)->assertUnauthorized();
    expect(User::where('email', 'owner@expiry.test')->firstOrFail()->tokens()->count())->toBe(1);
});
