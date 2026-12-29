<?php

use App\Models\User;
use App\Modules\Platform\Models\PlatformAuditLog;
use App\Modules\Platform\Models\PlatformRole;
use App\Modules\Tenancy\Models\Tenant;

function switchAdminHeaders(): array
{
    $admin = User::factory()->make();
    $admin->role = 'platform_admin';
    $admin->platform_role_id = PlatformRole::superAdmin()->id;
    $admin->save();

    return ['Authorization' => 'Bearer '.$admin->createToken('t', ['platform'])->plainTextToken];
}

it('starts with online payment off for a restaurant that signs up', function () {
    $tenant = Tenant::create(['name' => 'New Place', 'slug' => 'new-place']);

    expect($tenant->fresh()->online_payments_enabled)->toBeFalse();
});

it('lets a platform admin switch one restaurant without touching another', function () {
    $mine = Tenant::factory()->create(['online_payments_enabled' => false]);
    $other = Tenant::factory()->create(['online_payments_enabled' => false]);
    $url = "/api/v1/platform/restaurants/{$mine->public_id}/online-payments";

    $this->putJson($url, ['enabled' => true], switchAdminHeaders())->assertOk()->assertJsonPath('data.online_payments_enabled', true);

    expect($mine->fresh()->online_payments_enabled)->toBeTrue()
        ->and($other->fresh()->online_payments_enabled)->toBeFalse()
        ->and(PlatformAuditLog::query()->where('action', 'online_payments_enabled')->where('restaurant_id', $mine->id)->count())->toBe(1);
});

it('does not let a restaurant owner switch it', function () {
    $tenant = Tenant::factory()->create(['online_payments_enabled' => false]);
    $owner = User::factory()->make();
    $owner->tenant_id = $tenant->id;
    $owner->role = 'owner';
    $owner->save();

    $this->putJson("/api/v1/platform/restaurants/{$tenant->public_id}/online-payments", ['enabled' => true],
        ['Authorization' => 'Bearer '.$owner->createToken('t')->plainTextToken])->assertForbidden();

    expect($tenant->fresh()->online_payments_enabled)->toBeFalse();
});
