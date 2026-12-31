<?php

use App\Modules\Tenancy\Models\Tenant;

// Reuses dinerSetup from the ordering tests.
it('shows the owner\'s Bangla dish text and tagline on the guest menu', function () {
    $s = dinerSetup();
    $item = DB::table('menu_items')->where('public_id', $s['tea'])->first();
    DB::table('menu_items')->where('id', $item->id)->update(['description_bn' => 'গরম চা']);
    $tenant = Tenant::where('slug', 'urban-plate')->firstOrFail();
    $tenant->settings = ($tenant->settings ?? []) + ['tagline_bn' => 'টেবিলেই পরিবেশন'];
    $tenant->save();

    $menu = $this->getJson("/api/v1/t/{$s['token']}/menu")->assertOk()->json();
    expect(json_encode($menu, JSON_UNESCAPED_UNICODE))->toContain('গরম চা');
    $this->getJson("/api/v1/t/{$s['token']}")->assertOk()->assertJsonPath('restaurant.tagline_bn', 'টেবিলেই পরিবেশন');
});
