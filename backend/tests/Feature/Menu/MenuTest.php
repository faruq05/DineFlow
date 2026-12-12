<?php

use App\Modules\Menu\Models\MenuCategory;
use App\Modules\Menu\Models\MenuItem;
use App\Models\User;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Storage\FileStorageProvider;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/** Signs up a restaurant and returns ['Authorization' => 'Bearer ...'] for its owner. */
function ownerAuth(string $restaurant): array
{
    $res = test()->postJson('/api/v1/auth/signup', [
        'restaurant_name' => $restaurant,
        'name' => 'Owner',
        'email' => 'o'.uniqid().'@example.test',
        'password' => 'correct-horse-9',
    ])->assertCreated();

    return ['Authorization' => 'Bearer '.$res->json('token')];
}

/** Adds a staff member of the given role to the owner's restaurant. */
function staffAuth(array $ownerHeaders, string $role): array
{
    $owner = User::where('email', test()->getJson('/api/v1/me', $ownerHeaders)->json('user.email'))->firstOrFail();
    $user = User::factory()->make(); // role is not mass-assignable on purpose: set it explicitly
    $user->tenant_id = $owner->tenant_id;
    $user->role = $role;
    $user->save();

    return ['Authorization' => 'Bearer '.$user->createToken('t')->plainTextToken];
}

beforeEach(fn () => Storage::fake('public'));

it('owner creates a category and an item with minor-unit price', function () {
    $h = ownerAuth('Urban Plate');

    $cat = $this->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Mains'], $h)->assertCreated();
    $this->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $cat->json('data.id'),
        'name_en' => 'Beef Burger',
        'price_minor' => 49900, // BDT 499.00
    ], $h)->assertCreated()->assertJsonPath('data.price_minor', 49900);

    $this->getJson('/api/v1/dashboard/menu', $h)
        ->assertOk()->assertJsonPath('data.0.items.0.name_en', 'Beef Burger');
});

it('rejects non-integer or negative prices', function () {
    $h = ownerAuth('Urban Plate');
    $cat = $this->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Mains'], $h)->json('data.id');

    $this->postJson('/api/v1/dashboard/menu/items', ['menu_category_id' => $cat, 'name_en' => 'X', 'price_minor' => 12.5], $h)
        ->assertUnprocessable()->assertJsonValidationErrors('price_minor');
    $this->postJson('/api/v1/dashboard/menu/items', ['menu_category_id' => $cat, 'name_en' => 'X', 'price_minor' => -1], $h)
        ->assertUnprocessable()->assertJsonValidationErrors('price_minor');
});

it('uploads an item image to local storage', function () {
    $h = ownerAuth('Urban Plate');
    $cat = $this->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Mains'], $h)->json('data.id');

    $res = $this->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $cat,
        'name_en' => 'Pizza',
        'price_minor' => 30000,
        'image' => UploadedFile::fake()->image('pizza.jpg', 400, 300),
    ], $h)->assertCreated();

    $path = MenuItem::find($res->json('data.id'))->image_path;
    expect($path)->toStartWith('menu/');
    Storage::disk('public')->assertExists($path);
    expect($res->json('data.image_url'))->toBeString();
});

it('rejects a non-image upload', function () {
    $h = ownerAuth('Urban Plate');
    $cat = $this->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Mains'], $h)->json('data.id');

    $this->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $cat, 'name_en' => 'X', 'price_minor' => 1,
        'image' => UploadedFile::fake()->create('evil.php', 10, 'text/plain'),
    ], $h)->assertUnprocessable()->assertJsonValidationErrors('image');
});

it('waiters and kitchen can read the menu but not change it', function () {
    $owner = ownerAuth('Urban Plate');
    $this->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Mains'], $owner);

    $waiter = staffAuth($owner, 'waiter');
    $this->getJson('/api/v1/dashboard/menu', $waiter)->assertOk();
    $this->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Hack'], $waiter)->assertForbidden();
});

it('cross-tenant: tenant B cannot read, edit, delete or attach to tenant A menu', function () {
    $a = ownerAuth('Alpha Grill');
    $b = ownerAuth('Beta Kitchen');

    $catA = $this->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'A-cat'], $a)->json('data.id');
    $itemA = $this->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $catA, 'name_en' => 'A-item', 'price_minor' => 100,
    ], $a)->json('data.id');

    // B sees only its own (empty) menu.
    $this->getJson('/api/v1/dashboard/menu', $b)->assertOk()->assertJsonCount(0, 'data');

    // B cannot edit or delete A's records (404 via scoped route binding).
    $this->patchJson("/api/v1/dashboard/menu/categories/$catA", ['name_en' => 'pwned'], $b)->assertNotFound();
    $this->postJson("/api/v1/dashboard/menu/items/$itemA", ['name_en' => 'pwned'], $b)->assertNotFound();
    $this->deleteJson("/api/v1/dashboard/menu/items/$itemA", [], $b)->assertNotFound();

    // B cannot attach an item to A's category (validation rejects it).
    $this->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $catA, 'name_en' => 'sneaky', 'price_minor' => 1,
    ], $b)->assertUnprocessable()->assertJsonValidationErrors('menu_category_id');

    // A's data is intact.
    expect(MenuItem::withoutGlobalScopes()->find($itemA)->name_en)->toBe('A-item');
});

it('owner can update and delete their own menu records', function () {
    $h = ownerAuth('Urban Plate');
    $cat = $this->postJson('/api/v1/dashboard/menu/categories', ['name_en' => 'Mains'], $h)->json('data.id');
    $item = $this->postJson('/api/v1/dashboard/menu/items', [
        'menu_category_id' => $cat, 'name_en' => 'Old', 'price_minor' => 100,
    ], $h)->json('data.id');

    $this->patchJson("/api/v1/dashboard/menu/categories/$cat", ['name_en' => 'Starters'], $h)
        ->assertOk()->assertJsonPath('data.name_en', 'Starters');
    $this->postJson("/api/v1/dashboard/menu/items/$item", ['name_en' => 'New', 'price_minor' => 250], $h)
        ->assertOk()->assertJsonPath('data.price_minor', 250)->assertJsonPath('data.name_en', 'New');
    $this->deleteJson("/api/v1/dashboard/menu/items/$item", [], $h)->assertNoContent();
    expect(MenuItem::withoutGlobalScopes()->find($item))->toBeNull();
});
