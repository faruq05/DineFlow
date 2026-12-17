<?php

use App\Models\User;
use App\Modules\Platform\Models\PlatformAuditLog;
use App\Modules\Platform\Models\PlatformRole;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Mail\EmailProvider;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

// Reuses dinerSetup / placeOrder / staffHeaders from the ordering and billing tests.

function generatedPassword(): string
{
    static $password = null;

    return $password ??= 'Gen-'.bin2hex(random_bytes(12));
}

function platformAdmin(string $email = 'root@dineflow.test', ?string $password = null): User
{
    $password ??= generatedPassword();
    $user = new User(['name' => 'Root Admin', 'email' => $email, 'password' => $password]);
    $user->tenant_id = null;
    $user->role = 'platform_admin';
    $user->platform_role_id = PlatformRole::superAdmin()->id;
    $user->save();

    return $user;
}

/** Signs in the way the Platform Admin app does, and returns the headers for the platform API. */
function platformHeaders(): array
{
    platformAdmin();
    $token = test()->postJson('/api/v1/platform/auth/login', ['email' => 'root@dineflow.test', 'password' => generatedPassword()])->assertOk()->json('token');

    return ['Authorization' => 'Bearer '.$token];
}

/** Copies a restaurant's first order $count times with another status and time, so history can be built without the whole diner flow. */
function cloneOrders(string $slug, int $count, string $status, CarbonInterface $at): void
{
    $tenant = Tenant::query()->where('slug', $slug)->firstOrFail();
    $base = (array) DB::table('orders')->where('tenant_id', $tenant->id)->orderBy('id')->first();
    $number = (int) DB::table('orders')->where('tenant_id', $tenant->id)->max('number');
    unset($base['id']);
    for ($i = 0; $i < $count; $i++) {
        DB::table('orders')->insert([...$base, 'public_id' => (string) Str::ulid(), 'number' => ++$number, 'idempotency_key' => 'clone-'.Str::random(12),
            'request_hash' => hash('sha256', Str::random(20)), 'status' => $status, 'created_at' => $at, 'updated_at' => $at]);
    }
}

function publicId(string $slug): string
{
    return (string) Tenant::query()->where('slug', $slug)->value('public_id');
}

it('signs a platform admin in with a platform-only token and keeps restaurant accounts out', function () {
    platformAdmin();
    $owner = dinerSetup('Alpha Grill');

    $login = $this->postJson('/api/v1/platform/auth/login', ['email' => 'root@dineflow.test', 'password' => generatedPassword()])->assertOk();
    expect($login->json('token'))->toBeString()->and($login->json('expires_at'))->toBeString();
    $headers = ['Authorization' => 'Bearer '.$login->json('token')];
    $this->getJson('/api/v1/platform/me', $headers)->assertOk()->assertJsonPath('user.email', 'root@dineflow.test');
    // The token is for the platform only: it opens no restaurant's dashboard.
    $this->getJson('/api/v1/dashboard/orders', $headers)->assertForbidden();
    expect(DB::table('personal_access_tokens')->where('name', 'platform')->value('abilities'))->toBe('["platform"]');

    // A wrong password, an unknown email and a restaurant owner all get the same answer.
    foreach ([['root@dineflow.test', 'wrong-'.bin2hex(random_bytes(12))], ['nobody@dineflow.test', generatedPassword()], [User::query()->where('role', 'owner')->value('email'), generatedPassword()]] as [$email, $password]) {
        $this->postJson('/api/v1/platform/auth/login', ['email' => $email, 'password' => $password])->assertStatus(422)->assertJsonPath('errors.email.0', 'Invalid credentials.');
    }
    // And the platform account cannot use the restaurant sign-in.
    $this->postJson('/api/v1/auth/login', ['email' => 'root@dineflow.test', 'password' => generatedPassword()])->assertStatus(422)->assertJsonPath('errors.email.0', 'Invalid credentials.');
    expect($owner['token'])->toBeString();

    $this->postJson('/api/v1/platform/auth/logout', [], $headers)->assertOk();
    $this->app['auth']->forgetGuards();
    $this->getJson('/api/v1/platform/me', $headers)->assertUnauthorized();
});

it('turns every platform route away from restaurant staff and signed-out visitors', function () {
    $s = dinerSetup('Alpha Grill');
    $id = publicId('alpha-grill');
    $routes = [
        ['getJson', '/api/v1/platform/me'], ['getJson', '/api/v1/platform/overview'], ['getJson', '/api/v1/platform/restaurants'],
        ['getJson', "/api/v1/platform/restaurants/$id"], ['getJson', '/api/v1/platform/activity'],
        ['postJson', '/api/v1/platform/restaurants'], ['patchJson', "/api/v1/platform/restaurants/$id"],
        ['postJson', "/api/v1/platform/restaurants/$id/suspend"], ['postJson', "/api/v1/platform/restaurants/$id/activate"],
        ['postJson', "/api/v1/platform/restaurants/$id/invitation"], ['postJson', '/api/v1/platform/auth/logout'],
    ];
    foreach ([$s['h'], staffHeaders('waiter', 'alpha-grill'), staffHeaders('kitchen', 'alpha-grill')] as $headers) {
        foreach ($routes as [$method, $url]) {
            ($method === 'getJson' ? $this->getJson($url, $headers) : $this->{$method}($url, [], $headers))->assertForbidden();
        }
    }
    foreach ($routes as [$method, $url]) {
        $this->{$method}($url)->assertUnauthorized();
    }
    // A platform admin's token without the platform mark is turned away too.
    $user = platformAdmin();
    $limited = ['Authorization' => 'Bearer '.$user->createToken('other', ['something-else'])->plainTextToken];
    $this->getJson('/api/v1/platform/overview', $limited)->assertForbidden();
    expect(Tenant::query()->where('slug', 'alpha-grill')->value('status'))->toBe('active');
});

it('adds up the platform from real orders and never counts cancelled ones as sales', function () {
    $a = dinerSetup('Alpha Grill');
    $b = dinerSetup('Beta Kitchen');
    $first = placeOrder($a, 'key-alpha-0001');
    $this->travel(2)->minutes(); // the same phone may ask for a new code once a minute
    $second = placeOrder($a, 'key-alpha-0002');
    $third = placeOrder($b, 'key-beta-00001');
    $this->patchJson("/api/v1/dashboard/orders/{$second['id']}/status", ['status' => 'Cancelled'], $a['h'])->assertOk();

    $headers = platformHeaders();
    $data = $this->getJson('/api/v1/platform/overview', $headers)->assertOk()->json('data');
    expect($data['restaurants'])->toMatchArray(['total' => 2, 'active' => 2, 'suspended' => 0, 'new_in_period' => 2])
        ->and($data['orders'])->toMatchArray(['in_period' => 2, 'today' => 2, 'cancelled_in_period' => 1])
        ->and($data['sales'])->toHaveCount(1)
        ->and($data['sales'][0])->toMatchArray(['currency' => 'BDT', 'in_period' => $first['total'] + $third['total'], 'today' => $first['total'] + $third['total']])
        ->and(end($data['daily'])['orders'])->toBe(2)
        ->and($data['ranking'][0]['name'])->toBe('Alpha Grill')
        ->and($data['reviews'])->toBe(['count' => 0, 'average' => null])
        ->and($data['ai']['requests'])->toBe(0)
        ->and($data['unavailable'])->toBe(['subscriptions', 'sms_usage', 'whatsapp_usage', 'system_health']);
    expect($data['ranking'][0]['orders'])->toBe(1);
    $this->getJson('/api/v1/platform/overview?days=5', $headers)->assertStatus(422);
});

it('raises a warning only when the numbers support it', function () {
    $quiet = dinerSetup('Quiet Cafe');
    $busy = dinerSetup('Busy Bistro');
    $fresh = dinerSetup('Fresh Start');
    $off = dinerSetup('Paused Place');
    placeOrder($quiet, 'key-quiet-0001');
    placeOrder($busy, 'key-busy-00001');
    placeOrder($fresh, 'key-fresh-0001');
    placeOrder($off, 'key-off-000001');
    // Quiet: its last order is 10 days old. Busy: 25 orders last week, 5 this week, and many cancelled.
    DB::table('orders')->where('tenant_id', Tenant::where('slug', 'quiet-cafe')->value('id'))->update(['created_at' => now()->subDays(10)]);
    DB::table('tenants')->whereIn('slug', ['quiet-cafe', 'busy-bistro', 'paused-place'])->update(['created_at' => now()->subDays(60)]);
    cloneOrders('busy-bistro', 24, 'Served', now()->subDays(10));
    cloneOrders('busy-bistro', 4, 'Served', now()->subDays(2));
    cloneOrders('busy-bistro', 12, 'Cancelled', now()->subDays(3));
    DB::table('orders')->where('tenant_id', Tenant::where('slug', 'paused-place')->value('id'))->update(['created_at' => now()->subDays(20)]);
    $headers = platformHeaders();
    $this->postJson('/api/v1/platform/restaurants/'.publicId('paused-place').'/suspend', ['reason' => 'Unpaid'], $headers)->assertOk();

    $kinds = collect($this->getJson('/api/v1/platform/overview', $headers)->assertOk()->json('data.attention'))
        ->groupBy(fn ($f) => $f['restaurant']['name'])->map(fn ($f) => $f->pluck('kind')->sort()->values()->all())->all();

    expect($kinds)->toHaveKeys(['Quiet Cafe', 'Busy Bistro'])->not->toHaveKeys(['Fresh Start', 'Paused Place'])
        ->and($kinds['Quiet Cafe'])->toBe(['inactive'])
        ->and($kinds['Busy Bistro'])->toBe(['high_cancellations', 'orders_dropped']);
});

it('lists restaurants with their own figures and keeps one restaurant out of another', function () {
    $a = dinerSetup('Alpha Grill');
    $b = dinerSetup('Beta Kitchen');
    $one = placeOrder($a, 'key-alpha-0001');
    $this->travel(2)->minutes();
    placeOrder($a, 'key-alpha-0002');
    placeOrder($b, 'key-beta-00001');
    $headers = platformHeaders();

    $list = $this->getJson('/api/v1/platform/restaurants', $headers)->assertOk()->assertJsonCount(2, 'data')->json('data');
    expect($list[0])->toMatchArray(['name' => 'Alpha Grill', 'status' => 'active', 'currency' => 'BDT', 'tables' => 1, 'staff' => 1, 'menu_items' => 2, 'orders' => 2])
        ->and($list[0]['period'])->toMatchArray(['orders' => 2, 'cancelled' => 0, 'trend_percent' => null, 'reviews' => 0, 'rating' => null])
        ->and($list[0]['period']['sales'])->toBe($one['total'] * 2)
        ->and($list[1]['period']['orders'])->toBe(1);

    $detail = $this->getJson('/api/v1/platform/restaurants/'.publicId('alpha-grill').'?days=30', $headers)->assertOk()->json('data');
    expect($detail['period']['orders'])->toBe(2)
        ->and($detail['owners'])->toHaveCount(1)
        ->and($detail['staff_by_role'])->toBe(['owner' => 1, 'waiter' => 0, 'kitchen' => 0])
        ->and($detail['tables_with_qr'])->toBe(1)
        ->and($detail['orders_by_status'])->toBe(['New' => 2])
        ->and($detail['top_dishes'][0])->toMatchArray(['name' => 'Burger', 'qty' => 4])
        ->and(end($detail['daily']))->toMatchArray(['orders' => 2, 'sales' => $one['total'] * 2])
        ->and(array_sum(array_column($detail['peak_hours'], 'orders')))->toBe(2)
        ->and($detail['unavailable'])->toContain('subscription');
    $this->getJson('/api/v1/platform/restaurants/'.publicId('beta-kitchen'), $headers)->assertOk()->assertJsonPath('data.period.orders', 1);
    $this->getJson('/api/v1/platform/restaurants/01JZZZZZZZZZZZZZZZZZZZZZZZ', $headers)->assertNotFound();
});

it('never puts guest details or secrets in a platform response', function () {
    $s = dinerSetup('Alpha Grill');
    placeOrder($s, 'key-alpha-0001');
    $headers = platformHeaders();
    $everything = collect([
        '/api/v1/platform/overview', '/api/v1/platform/restaurants', '/api/v1/platform/restaurants/'.publicId('alpha-grill'), '/api/v1/platform/activity',
    ])->map(fn (string $url) => $this->getJson($url, $headers)->assertOk()->getContent())->implode(' ');

    foreach (['01712345678', 'Rafi', 'password', 'remember_token', 'qr_token', 'unsubscribe', '$2y$', $s['token']] as $secret) {
        expect($everything)->not->toContain($secret);
    }
});

it('creates a restaurant and mails the owner a link to choose a password', function () {
    $mail = new class implements EmailProvider
    {
        public array $sent = [];

        public function send(string $to, string $subject, string $text): void
        {
            $this->sent[] = [$to, $text];
        }
    };
    app()->instance(EmailProvider::class, $mail);
    $headers = platformHeaders();

    $res = $this->postJson('/api/v1/platform/restaurants', ['restaurant_name' => 'Gamma Grill', 'owner_name' => 'Gina Owner', 'owner_email' => 'gina@gamma.test', 'timezone' => 'Asia/Dhaka'], $headers)
        ->assertCreated()->assertJsonPath('data.invite_sent', true);
    expect($res->getContent())->not->toContain('password');
    $owner = User::query()->where('email', 'gina@gamma.test')->sole();
    expect($owner->role)->toBe('owner')->and($owner->tenant->name)->toBe('Gamma Grill')->and($owner->tenant->status)->toBe('active');

    // The owner has no usable password until they use the emailed link, which works once.
    $this->postJson('/api/v1/auth/login', ['email' => 'gina@gamma.test', 'password' => ''])->assertStatus(422);
    preg_match('/token=(\w+)&email=/', $mail->sent[0][1], $link);
    $newPassword = 'Gen-'.bin2hex(random_bytes(12));
    $this->postJson('/api/v1/auth/password/reset', ['email' => 'gina@gamma.test', 'token' => $link[1], 'password' => $newPassword])->assertOk();
    $this->postJson('/api/v1/auth/login', ['email' => 'gina@gamma.test', 'password' => $newPassword])->assertOk()->assertJsonPath('restaurant.name', 'Gamma Grill');

    $this->postJson('/api/v1/platform/restaurants', ['restaurant_name' => 'Delta', 'owner_name' => 'X', 'owner_email' => 'gina@gamma.test'], $headers)->assertStatus(422);
    $this->postJson("/api/v1/platform/restaurants/{$res->json('data.id')}/invitation", [], $headers)->assertOk()->assertJsonPath('data.invite_sent', true);
    expect($mail->sent)->toHaveCount(2)
        ->and(PlatformAuditLog::query()->where('action', 'restaurant_created')->value('restaurant_name'))->toBe('Gamma Grill');
});

it('edits a restaurant, but never its currency', function () {
    dinerSetup('Alpha Grill');
    $headers = platformHeaders();
    $id = publicId('alpha-grill');

    $this->patchJson("/api/v1/platform/restaurants/$id", ['name' => 'Alpha Grill & Bar', 'timezone' => 'Asia/Kolkata', 'currency' => 'USD'], $headers)->assertOk();
    $tenant = Tenant::query()->where('public_id', $id)->sole();
    expect($tenant->name)->toBe('Alpha Grill & Bar')->and($tenant->timezone)->toBe('Asia/Kolkata')->and($tenant->currency)->toBe('BDT');
    $this->patchJson("/api/v1/platform/restaurants/$id", ['timezone' => 'Not/AZone'], $headers)->assertStatus(422);
    expect(PlatformAuditLog::query()->where('action', 'restaurant_updated')->value('meta'))->toHaveKey('changed.name');
});

it('suspends a restaurant completely and brings it back untouched', function () {
    $s = dinerSetup('Alpha Grill');
    $other = dinerSetup('Beta Kitchen');
    $order = placeOrder($s, 'key-alpha-0001');
    $headers = platformHeaders();
    $id = publicId('alpha-grill');
    $this->getJson('/api/v1/dashboard/orders', $s['h'])->assertOk();

    $this->postJson("/api/v1/platform/restaurants/$id/suspend", ['reason' => 'Unpaid invoice'], $headers)->assertOk()->assertJsonPath('data.status', 'suspended');
    $this->app['auth']->forgetGuards();
    // Staff are signed out and cannot sign back in; guests cannot reach the menu or order.
    $this->getJson('/api/v1/dashboard/orders', $s['h'])->assertUnauthorized();
    $email = User::query()->where('role', 'owner')->whereHas('tenant', fn ($q) => $q->where('slug', 'alpha-grill'))->value('email');
    User::query()->where('email', $email)->update(['password' => Hash::make(generatedPassword())]);
    $this->postJson('/api/v1/auth/login', ['email' => $email, 'password' => generatedPassword()])->assertStatus(422)->assertJsonPath('errors.email.0', fn ($m) => str_contains($m, 'suspended'));
    $this->getJson("/api/v1/t/{$s['token']}/menu")->assertNotFound();
    $this->postJson("/api/v1/t/{$s['token']}/quote", ['lines' => [['item_id' => $s['tea'], 'qty' => 1]]])->assertNotFound();
    // Another restaurant is not affected, and the platform still sees the suspended one with its history.
    $this->getJson("/api/v1/t/{$other['token']}/menu")->assertOk();
    $this->getJson('/api/v1/dashboard/orders', $other['h'])->assertOk();
    $detail = $this->getJson("/api/v1/platform/restaurants/$id", $headers)->assertOk()->json('data');
    expect($detail)->toMatchArray(['status' => 'suspended', 'suspended_reason' => 'Unpaid invoice'])->and($detail['period']['orders'])->toBe(1)->and($detail['flags'])->toBe([]);
    $this->postJson("/api/v1/platform/restaurants/$id/suspend", [], $headers)->assertStatus(422);
    $this->getJson('/api/v1/platform/overview', $headers)->assertJsonPath('data.restaurants.suspended', 1);

    $this->postJson("/api/v1/platform/restaurants/$id/activate", [], $headers)->assertOk()->assertJsonPath('data.status', 'active');
    $this->postJson("/api/v1/platform/restaurants/$id/activate", [], $headers)->assertStatus(422);
    $this->getJson("/api/v1/t/{$s['token']}/menu")->assertOk();
    $signedIn = $this->postJson('/api/v1/auth/login', ['email' => $email, 'password' => generatedPassword()])->assertOk();
    $this->getJson('/api/v1/dashboard/orders', ['Authorization' => 'Bearer '.$signedIn->json('token')])->assertOk()->assertJsonCount(1, 'data');
    expect($order['id'])->toBeString()
        ->and(PlatformAuditLog::query()->whereIn('action', ['restaurant_suspended', 'restaurant_activated'])->count())->toBe(2);

    $log = $this->getJson('/api/v1/platform/activity', $headers)->assertOk()->json('data');
    expect(collect($log)->pluck('action')->all())->toContain('restaurant_suspended', 'restaurant_activated', 'login');
});

it('records failed platform sign-ins for a real admin, without storing what was typed', function () {
    platformAdmin();
    $this->postJson('/api/v1/platform/auth/login', ['email' => 'root@dineflow.test', 'password' => 'wrong-'.bin2hex(random_bytes(12))])->assertStatus(422);
    $log = PlatformAuditLog::query()->where('action', 'login_failed')->sole();
    expect($log->actor_name)->toBe('Root Admin')->and($log->meta)->toBeNull();
});
