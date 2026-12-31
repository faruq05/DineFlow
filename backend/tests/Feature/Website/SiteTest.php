<?php

use App\Modules\Platform\PlatformSettings;
use App\Support\Mail\EmailProvider;
use Illuminate\Support\Facades\DB;

// Reuses platformHeaders / staffWith / newPlan from the platform tests.

function demoRequest(array $over = []): array
{
    return array_merge(['kind' => 'demo', 'name' => 'Nadia Karim', 'email' => 'nadia@example.test', 'phone' => '+880 1712-345678', 'restaurant_name' => 'River Table',
        'restaurant_type' => 'restaurant', 'branches' => 1, 'message' => 'We have 18 tables.'], $over);
}

function sendInquiry(array $body, string $key = 'site-key-0001')
{
    return test()->postJson('/api/v1/site/inquiries', $body, ['Idempotency-Key' => $key]);
}

it('shows only active plans, filled-in contact details and the sign-in addresses', function () {
    $staff = platformHeaders();
    newPlan($staff, 'growth');
    DB::table('platform_plans')->where('id', newPlan($staff, 'hidden'))->update(['is_active' => false]);
    PlatformSettings::set('site_email', 'hello@example.test', null);

    $data = $this->getJson('/api/v1/site')->assertOk()->json('data');
    expect(array_column($data['plans'], 'name'))->toBe(['Growth'])
        ->and($data['plans'][0]['prices'])->toBe(['month' => 100000, 'quarter' => 270000, 'year' => 1000000])
        ->and($data['plans'][0]['limits'])->toBe(['tables' => 20, 'staff_accounts' => null])
        ->and($data['plans'][0])->not->toHaveKeys(['id', 'code', 'subscribers'])
        ->and($data['contact'])->toBe(['email' => 'hello@example.test', 'phone' => null, 'address' => null, 'hours' => null])
        ->and($data['portals'])->toBe(['restaurant' => config('dineflow.dashboard_url'), 'platform' => config('dineflow.platform_url')]);
});

it('stores a demo request once, tells DineFlow staff and emails a copy', function () {
    $staff = platformHeaders();
    PlatformSettings::set('inquiry_email', 'sales@example.test', null);
    $this->mock(EmailProvider::class)->shouldReceive('send')->once()->withArgs(fn ($to, $subject, $text) => $to === 'sales@example.test' && str_contains($text, 'River Table'));

    $ref = sendInquiry(demoRequest())->assertCreated()->json('data.reference');
    sendInquiry(demoRequest())->assertOk()->assertJsonPath('data.reference', $ref);
    sendInquiry(demoRequest(['name' => 'Someone else']))->assertStatus(409);
    expect(DB::table('website_inquiries')->count())->toBe(1);

    $this->getJson('/api/v1/platform/notifications', $staff)->assertJsonPath('unread', 1)->assertJsonPath('data.0.title', 'Demo request from River Table');
    $row = $this->getJson('/api/v1/platform/support/inquiries?q=river', $staff)->assertOk()->assertJsonCount(1, 'data')->json('data.0');
    expect($row['status'])->toBe('new')->and($row['phone'])->toBe('+880 1712-345678');
    $this->patchJson("/api/v1/platform/support/inquiries/{$row['id']}", ['status' => 'contacted', 'note' => 'Called back'], $staff)->assertOk()->assertJsonPath('data.status', 'contacted');
    $this->getJson('/api/v1/platform/support/inquiries?status=new', $staff)->assertJsonCount(0, 'data');
});

it('keeps an inquiry when the email copy fails', function () {
    PlatformSettings::set('inquiry_email', 'sales@example.test', null);
    $this->mock(EmailProvider::class)->shouldReceive('send')->andThrow(new RuntimeException('mail is down'));
    sendInquiry(['kind' => 'contact', 'topic' => 'partnership', 'name' => 'Omar', 'email' => 'omar@example.test', 'message' => 'Can we work together?'])->assertCreated();
    expect(DB::table('website_inquiries')->count())->toBe(1);
});

it('refuses incomplete, malformed and bot-filled forms', function () {
    sendInquiry(['kind' => 'demo'])->assertStatus(422)->assertJsonValidationErrors(['name', 'email', 'phone', 'restaurant_name', 'restaurant_type', 'branches']);
    sendInquiry(['kind' => 'contact', 'name' => 'A', 'email' => 'nope', 'message' => 'short'])->assertStatus(422)->assertJsonValidationErrors(['topic', 'email', 'message']);
    sendInquiry(demoRequest(['phone' => 'call me']))->assertStatus(422)->assertJsonValidationErrors(['phone']);
    sendInquiry(demoRequest(['fax_number' => '123']))->assertStatus(422)->assertJsonValidationErrors(['fax_number']);
    expect(DB::table('website_inquiries')->count())->toBe(0);
});

it('shows inquiries only to DineFlow staff with the support permission', function () {
    sendInquiry(demoRequest())->assertCreated();
    $id = DB::table('website_inquiries')->value('public_id');
    $this->getJson('/api/v1/platform/support/inquiries')->assertUnauthorized();
    $this->getJson('/api/v1/platform/support/inquiries', signupOwner('Alpha Grill'))->assertForbidden();
    $viewer = staffWith(['support.view']);
    $this->getJson("/api/v1/platform/support/inquiries/$id", $viewer)->assertOk();
    $this->patchJson("/api/v1/platform/support/inquiries/$id", ['status' => 'closed'], $viewer)->assertForbidden();
    $this->getJson('/api/v1/platform/support/inquiries', staffWith(['overview.view'], 'other@dineflow.test'))->assertForbidden();
});
