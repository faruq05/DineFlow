<?php

use App\Models\User;
use App\Modules\QRManagement\Models\DiningTable;
use App\Modules\QRManagement\QrTokenService;
use App\Modules\Tenancy\Models\Tenant;

function tableAuth(string $restaurant, string $role = 'owner'): array
{
    $res = test()->postJson('/api/v1/auth/signup', [
        'restaurant_name' => $restaurant,
        'name' => 'Owner',
        'email' => 'q'.uniqid().'@example.test',
        'password' => 'correct-horse-9',
    ])->assertCreated();

    return ['Authorization' => 'Bearer '.$res->json('token')];
}

function createTable(array $h, string $name = 'T1'): int
{
    return test()->postJson('/api/v1/dashboard/tables', ['name' => $name, 'capacity' => 4], $h)
        ->assertCreated()->json('data.id');
}

it('issues a 64-hex token, returns it once, and stores only its hash', function () {
    $h = tableAuth('Urban Plate');
    $id = createTable($h);

    $res = $this->postJson("/api/v1/dashboard/tables/$id/qr", [], $h)->assertCreated();
    $raw = $res->json('qr_token');

    expect($raw)->toMatch('/^[a-f0-9]{64}$/')
        ->and($res->json('qr_url'))->toEndWith("/t/$raw")
        ->and($res->json('data.has_active_qr'))->toBeTrue();

    $stored = DiningTable::withoutGlobalScopes()->find($id);
    expect($stored->qr_token_hash)->toBe(QrTokenService::hash($raw))
        ->and($stored->qr_token_hash)->not->toBe($raw);

    // Listing never reveals the token or its hash.
    $this->getJson('/api/v1/dashboard/tables', $h)->assertOk()
        ->assertJsonMissingPath('data.0.qr_token_hash')
        ->assertJsonPath('data.0.has_active_qr', true);
});

it('public token resolves to table and restaurant only; unknown token is 404', function () {
    $h = tableAuth('Urban Plate');
    $id = createTable($h);
    $raw = $this->postJson("/api/v1/dashboard/tables/$id/qr", [], $h)->json('qr_token');

    $this->getJson("/api/v1/t/$raw")->assertOk()
        ->assertJsonPath('table.name', 'T1')
        ->assertJsonPath('restaurant.name', 'Urban Plate')
        ->assertJsonMissingPath('restaurant.id')
        ->assertJsonMissingPath('table.id');

    $this->getJson('/api/v1/t/'.str_repeat('0', 64))->assertNotFound();
    $this->getJson('/api/v1/t/not-a-token')->assertNotFound();
});

it('rotating invalidates the old token; revoking kills the new one', function () {
    $h = tableAuth('Urban Plate');
    $id = createTable($h);
    $old = $this->postJson("/api/v1/dashboard/tables/$id/qr", [], $h)->json('qr_token');
    $new = $this->postJson("/api/v1/dashboard/tables/$id/qr", [], $h)->json('qr_token');

    $this->getJson("/api/v1/t/$old")->assertNotFound();
    $this->getJson("/api/v1/t/$new")->assertOk();

    $this->deleteJson("/api/v1/dashboard/tables/$id/qr", [], $h)->assertOk()
        ->assertJsonPath('data.has_active_qr', false);
    $this->getJson("/api/v1/t/$new")->assertNotFound();
});

it('inactive table QR does not resolve', function () {
    $h = tableAuth('Urban Plate');
    $id = createTable($h);
    $raw = $this->postJson("/api/v1/dashboard/tables/$id/qr", [], $h)->json('qr_token');
    DiningTable::withoutGlobalScopes()->whereKey($id)->update(['is_active' => false]);

    $this->getJson("/api/v1/t/$raw")->assertNotFound();
});

it('waiters cannot create tables or issue QR codes', function () {
    $owner = tableAuth('Urban Plate');
    $id = createTable($owner);

    $res = $this->postJson('/api/v1/auth/signup', [
        'restaurant_name' => 'Other', 'name' => 'x', 'email' => 'w'.uniqid().'@example.test', 'password' => 'correct-horse-9',
    ])->json(); // unrelated account, just to ensure a second login works
    expect($res['token'])->toBeString();

    $waiter = User::factory()->make();
    $waiter->tenant_id = Tenant::where('slug', 'urban-plate')->value('id');
    $waiter->role = 'waiter';
    $waiter->save();
    $wh = ['Authorization' => 'Bearer '.$waiter->createToken('w')->plainTextToken];

    $this->postJson('/api/v1/dashboard/tables', ['name' => 'Hack'], $wh)->assertForbidden();
    $this->postJson("/api/v1/dashboard/tables/$id/qr", [], $wh)->assertForbidden();
});

it('cross-tenant: tenant B cannot issue, revoke or see tenant A tables', function () {
    $a = tableAuth('Alpha Grill');
    $b = tableAuth('Beta Kitchen');
    $idA = createTable($a, 'A1');
    $raw = $this->postJson("/api/v1/dashboard/tables/$idA/qr", [], $a)->json('qr_token');

    $this->postJson("/api/v1/dashboard/tables/$idA/qr", [], $b)->assertNotFound();
    $this->deleteJson("/api/v1/dashboard/tables/$idA/qr", [], $b)->assertNotFound();
    $this->getJson('/api/v1/dashboard/tables', $b)->assertOk()->assertJsonCount(0, 'data');

    // A's QR still works after B's attempts.
    $this->getJson("/api/v1/t/$raw")->assertOk();
});

it('points QR links at this computer\'s network address while the app url is still localhost', function () {
    config(['dineflow.customer_url' => 'http://localhost:5173', 'dineflow.lan_host' => '192.168.0.20']);
    $h = tableAuth('Lan Plate');
    $id = createTable($h);

    $this->postJson("/api/v1/dashboard/tables/$id/qr", [], $h)->assertCreated()
        ->assertJsonPath('qr_url', fn ($u) => str_starts_with($u, 'http://192.168.0.20:5173/t/'));
});

it('keeps an address set on purpose and never trusts a public host', function () {
    config(['dineflow.customer_url' => 'https://order.example.com', 'dineflow.lan_host' => '192.168.0.20']);
    expect(\App\Support\Config\CustomerUrl::base())->toBe('https://order.example.com');

    config(['dineflow.customer_url' => 'http://localhost:5173', 'dineflow.lan_host' => 'evil.example.com']);
    expect(\App\Support\Config\CustomerUrl::base())->toBe('http://localhost:5173')
        ->and(\App\Support\Config\CustomerUrl::isPrivate('8.8.8.8'))->toBeFalse()
        ->and(\App\Support\Config\CustomerUrl::isPrivate('10.1.2.3'))->toBeTrue();
});
