<?php

use App\Models\User;
use App\Modules\Tenancy\Models\Tenant;

// Reuses dinerSetup (owner headers in $s['h']) and staffHeaders from the billing tests.

function enrolDevice(array $s): string
{
    $code = test()->postJson('/api/v1/dashboard/devices', ['name' => 'Kitchen tablet'], $s['h'])->assertCreated()->json('code');

    return test()->postJson('/api/v1/auth/device/enrol', ['code' => strtolower($code)])->assertOk()->json('device_token');
}

function waiterWithPin(string $pin = '4821'): User
{
    $user = User::factory()->make();
    $user->tenant_id = Tenant::where('slug', 'urban-plate')->value('id');
    $user->role = 'waiter';
    $user->save();
    test()->putJson("/api/v1/dashboard/staff/{$user->id}/pin", ['pin' => $pin], ['Authorization' => 'Bearer '.pinOwnerToken()])->assertOk();

    return $user;
}

function pinOwnerToken(): string
{
    $owner = User::where('tenant_id', Tenant::where('slug', 'urban-plate')->value('id'))->where('role', 'owner')->first();

    return $owner->createToken('t')->plainTextToken;
}

it('signs a waiter in with a PIN from an enrolled device only', function () {
    $s = dinerSetup();
    $waiter = waiterWithPin();
    $device = enrolDevice($s);
    $body = ['user_id' => $waiter->id, 'pin' => '4821'];

    $this->postJson('/api/v1/auth/pin-login', $body)->assertUnauthorized();
    $this->postJson('/api/v1/auth/pin-login', $body, ['X-Device-Token' => 'nope'])->assertUnauthorized();
    $this->getJson('/api/v1/auth/device/staff', ['X-Device-Token' => $device])->assertOk()->assertJsonPath('data.0.name', $waiter->name);

    $token = $this->postJson('/api/v1/auth/pin-login', $body, ['X-Device-Token' => $device])->assertOk()->assertJsonPath('user.role', 'waiter')->json('token');
    $this->getJson('/api/v1/dashboard/orders', ['Authorization' => "Bearer $token"])->assertOk();
});

it('refuses a wrong PIN, locks after five, and never lets an owner sign in by PIN', function () {
    $s = dinerSetup();
    $waiter = waiterWithPin();
    $device = ['X-Device-Token' => enrolDevice($s)];

    foreach (range(1, 5) as $i) {
        $this->postJson('/api/v1/auth/pin-login', ['user_id' => $waiter->id, 'pin' => '0000'], $device)->assertStatus(422);
    }
    $this->postJson('/api/v1/auth/pin-login', ['user_id' => $waiter->id, 'pin' => '4821'], $device)->assertStatus(422);

    $owner = User::where('role', 'owner')->where('tenant_id', $waiter->tenant_id)->first();
    $this->putJson("/api/v1/dashboard/staff/{$owner->id}/pin", ['pin' => '1234'], $s['h'])->assertNotFound();
});

it('stops a device after it is revoked, and a code works once', function () {
    $s = dinerSetup();
    $code = $this->postJson('/api/v1/dashboard/devices', ['name' => 'Bar phone'], $s['h'])->assertCreated()->json('code');
    $this->postJson('/api/v1/auth/device/enrol', ['code' => $code])->assertOk();
    $this->postJson('/api/v1/auth/device/enrol', ['code' => $code])->assertStatus(422);

    $device = enrolDevice($s);
    $id = $this->getJson('/api/v1/dashboard/devices', $s['h'])->json('data.1.id');
    $this->deleteJson("/api/v1/dashboard/devices/$id", [], $s['h'])->assertOk();
    $this->getJson('/api/v1/auth/device/staff', ['X-Device-Token' => $device])->assertUnauthorized();
});

it('keeps devices and PINs to the owner of that restaurant', function () {
    dinerSetup();
    $this->getJson('/api/v1/dashboard/devices', staffHeaders('waiter'))->assertForbidden();
    $this->postJson('/api/v1/dashboard/devices', ['name' => 'x'], staffHeaders('kitchen'))->assertForbidden();
});

it('ends PIN sessions when the device is revoked, the PIN changes or the shift is over', function () {
    $s = dinerSetup();
    $waiter = waiterWithPin();
    $device = ['X-Device-Token' => enrolDevice($s)];
    $login = fn (string $pin) => ['Authorization' => 'Bearer '.$this->postJson('/api/v1/auth/pin-login', ['user_id' => $waiter->id, 'pin' => $pin], $device)->assertOk()->json('token')];

    $first = $login('4821');
    $this->putJson("/api/v1/dashboard/staff/{$waiter->id}/pin", ['pin' => '7777'], ['Authorization' => 'Bearer '.pinOwnerToken()])->assertOk();
    $this->getJson('/api/v1/dashboard/orders', $first)->assertUnauthorized();

    $second = $login('7777');
    $this->travel(17)->hours();
    $this->getJson('/api/v1/dashboard/orders', $second)->assertUnauthorized();
    $this->travelBack();

    $third = $login('7777');
    $id = $this->getJson('/api/v1/dashboard/devices', $s['h'])->json('data.0.id');
    $this->deleteJson("/api/v1/dashboard/devices/$id", [], $s['h'])->assertOk();
    $this->getJson('/api/v1/dashboard/orders', $third)->assertUnauthorized();
});

it('stays locked after five wrong PINs until the owner sets a new one', function () {
    $s = dinerSetup();
    $waiter = waiterWithPin();
    $device = ['X-Device-Token' => enrolDevice($s)];
    foreach (range(1, 5) as $i) {
        $this->postJson('/api/v1/auth/pin-login', ['user_id' => $waiter->id, 'pin' => '0000'], $device)->assertStatus(422);
    }

    $this->travel(2)->days();
    $this->postJson('/api/v1/auth/pin-login', ['user_id' => $waiter->id, 'pin' => '4821'], $device)->assertStatus(422);
});
