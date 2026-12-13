<?php

it('shows a restaurant and its own menu by web name, and nothing of another restaurant', function () {
    $a = dinerSetup('Urban Plate');
    $b = dinerSetup('Spice House');
    $this->patchJson('/api/v1/dashboard/settings', ['slug' => 'spice-house-dhaka'], $b['h'])->assertOk()
        ->assertJsonPath('data.public_url', 'http://localhost:5173/r/spice-house-dhaka');

    $res = $this->getJson('/api/v1/r/urban-plate')->assertOk()->assertJsonPath('restaurant.name', 'Urban Plate');
    $ids = collect($res->json('categories'))->flatMap(fn ($c) => array_column($c['items'], 'id'));
    expect($ids)->toContain($a['burger'])->not->toContain($b['burger']);
    // No table token, charges or staff details on the public page.
    expect($res->json('restaurant'))->not->toHaveKeys(['charges', 'id']);
    $this->getJson('/api/v1/r/spice-house-dhaka')->assertOk()->assertJsonPath('restaurant.name', 'Spice House');
    $this->getJson('/api/v1/r/spice-house')->assertNotFound();
});

it('hides the page when the owner switches it off', function () {
    $s = dinerSetup();
    $this->patchJson('/api/v1/dashboard/settings', ['public_page' => false], $s['h'])->assertOk();

    $this->getJson('/api/v1/r/urban-plate')->assertNotFound();
});

it('refuses a web name that is taken, reserved or malformed', function (string $slug) {
    dinerSetup('Urban Plate');
    $b = dinerSetup('Spice House');

    $this->patchJson('/api/v1/dashboard/settings', ['slug' => $slug], $b['h'])->assertStatus(422);
})->with(['urban-plate', 'admin', 'Has Spaces', 'UPPER', '-dash', 'ab']);
