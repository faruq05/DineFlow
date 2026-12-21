<?php

use App\Models\User;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

// Reuses platformHeaders / staffWith / signupOwner / newPlan from the other platform tests.

/** @return array{0: array<string, string>, 1: string} owner headers and the restaurant's public id */
function ownerWithId(string $name): array
{
    $h = signupOwner($name);

    return [$h, (string) Tenant::query()->latest('id')->value('public_id')];
}

function ticketBody(array $over = []): array
{
    return array_merge(['category' => 'technical', 'subject' => 'Printer will not print', 'body' => 'The receipt printer stopped working today.'], $over);
}

it('runs a ticket from the restaurant to DineFlow and back, with files, notes and notifications', function () {
    Storage::fake('local');
    $staff = platformHeaders();
    [$owner] = ownerWithId('Alpha Grill');

    $res = $this->post('/api/v1/dashboard/help/tickets', ticketBody() + ['attachments' => [UploadedFile::fake()->create('shot.pdf', 50, 'application/pdf')]], $owner + ['Accept' => 'application/json'])->assertCreated();
    $id = $res->json('data.id');
    expect($res->json('data.number'))->toBe('T-00001')->and($res->json('data.status'))->toBe('open')->and($res->json('data.messages.0.attachments.0.name'))->toBe('shot.pdf');
    $file = $res->json('data.messages.0.attachments.0.id');
    Storage::disk('local')->assertExists(DB::table('support_attachments')->value('path'));

    // DineFlow is told, and sees the restaurant and its contact.
    $this->getJson('/api/v1/platform/notifications', $staff)->assertOk()->assertJsonPath('unread', 1)->assertJsonPath('data.0.kind', 'ticket_new');
    $list = $this->getJson('/api/v1/platform/support/tickets?q=alpha', $staff)->assertOk();
    expect($list->json('data.0.restaurant'))->toBe('Alpha Grill')->and($list->json('data.0.owner_email'))->toContain('@example.test');
    $this->getJson('/api/v1/platform/support/tickets?q=nothing-matches', $staff)->assertJsonCount(0, 'data');
    $this->get("/api/v1/platform/support/attachments/$file", $staff)->assertOk();
    $this->postJson('/api/v1/platform/notifications/read', [], $staff)->assertOk();
    $this->getJson('/api/v1/platform/notifications', $staff)->assertJsonPath('unread', 0);

    // An internal note stays inside DineFlow; a reply reaches the restaurant and moves the ticket on.
    $this->postJson("/api/v1/platform/support/tickets/$id/messages", ['body' => 'Looks like a driver issue', 'internal' => true], $staff)->assertCreated();
    $this->postJson("/api/v1/platform/support/tickets/$id/messages", ['body' => 'Please restart the printer.'], $staff)->assertCreated()->assertJsonPath('data.status', 'in_progress');
    $thread = $this->getJson("/api/v1/dashboard/help/tickets/$id", $owner)->assertOk();
    expect(array_column($thread->json('data.messages'), 'body'))->toBe(['The receipt printer stopped working today.', 'Please restart the printer.'])
        ->and($thread->json('data.messages.1.author'))->toBe('DineFlow support');
    $this->getJson('/api/v1/dashboard/help/notifications', $owner)->assertOk()->assertJsonPath('unread', 1)->assertJsonPath('data.0.kind', 'ticket_reply');
    $this->postJson('/api/v1/dashboard/help/notifications/read', [], $owner)->assertOk();
    $this->getJson('/api/v1/dashboard/help/notifications', $owner)->assertJsonPath('unread', 0);

    // Status, priority and assignment, each written to the activity log.
    $me = (int) User::query()->where('email', 'root@dineflow.test')->value('id');
    $this->patchJson("/api/v1/platform/support/tickets/$id", ['status' => 'waiting_restaurant', 'priority' => 'urgent', 'assigned_to' => $me], $staff)->assertOk()
        ->assertJsonPath('data.status', 'waiting_restaurant')->assertJsonPath('data.priority', 'urgent')->assertJsonPath('data.assignee', 'Root Admin');
    $this->patchJson("/api/v1/platform/support/tickets/$id", ['assigned_to' => 999999], $staff)->assertUnprocessable();
    expect(DB::table('platform_audit_logs')->where('action', 'ticket_updated')->count())->toBe(1);
    $this->getJson('/api/v1/platform/support/tickets?status=waiting_restaurant&priority=urgent&assigned=me', $staff)->assertJsonCount(1, 'data');

    // The restaurant answers: back to DineFlow's queue. Then closes, reopens, and cannot reply while closed.
    $this->postJson("/api/v1/dashboard/help/tickets/$id/messages", ['body' => 'Restarted, still broken.'], $owner)->assertCreated()->assertJsonPath('data.status', 'in_progress');
    $this->postJson("/api/v1/dashboard/help/tickets/$id/close", [], $owner)->assertOk()->assertJsonPath('data.status', 'closed');
    $this->postJson("/api/v1/dashboard/help/tickets/$id/messages", ['body' => 'More'], $owner)->assertUnprocessable();
    $this->postJson("/api/v1/platform/support/tickets/$id/messages", ['body' => 'More'], $staff)->assertUnprocessable();
    $this->postJson("/api/v1/dashboard/help/tickets/$id/reopen", [], $owner)->assertOk()->assertJsonPath('data.status', 'open');
    $this->postJson("/api/v1/dashboard/help/tickets/$id/close", [], $owner)->assertOk();
    DB::table('support_tickets')->update(['closed_at' => now()->subDays(15)]);
    $this->postJson("/api/v1/dashboard/help/tickets/$id/reopen", [], $owner)->assertUnprocessable();
});

it('keeps tickets apart between restaurants and hides DineFlow notes and files', function () {
    Storage::fake('local');
    $staff = platformHeaders();
    [$a] = ownerWithId('Alpha Grill');
    [$b, $bid] = ownerWithId('Beta Kitchen');
    $id = $this->post('/api/v1/dashboard/help/tickets', ticketBody() + ['attachments' => [UploadedFile::fake()->create('a.txt', 1, 'text/plain')]], $a + ['Accept' => 'application/json'])->assertCreated()->json('data.id');
    $file = (int) DB::table('support_attachments')->value('id');

    $this->getJson('/api/v1/dashboard/help/tickets', $b)->assertOk()->assertJsonCount(0, 'data');
    $this->getJson("/api/v1/dashboard/help/tickets/$id", $b)->assertNotFound();
    $this->postJson("/api/v1/dashboard/help/tickets/$id/messages", ['body' => 'hi'], $b)->assertNotFound();
    $this->postJson("/api/v1/dashboard/help/tickets/$id/close", [], $b)->assertNotFound();
    $this->get("/api/v1/dashboard/help/attachments/$file", $b)->assertNotFound();
    $this->get("/api/v1/dashboard/help/attachments/$file", $a)->assertOk();

    // A file on an internal note is never served to the restaurant.
    $this->post("/api/v1/platform/support/tickets/$id/messages", ['body' => 'note', 'internal' => '1', 'attachments' => [UploadedFile::fake()->create('n.txt', 1, 'text/plain')]], $staff + ['Accept' => 'application/json'])->assertCreated();
    $note = (int) DB::table('support_attachments')->orderByDesc('id')->value('id');
    $this->get("/api/v1/dashboard/help/attachments/$note", $a)->assertNotFound();

    // Staff roles: the waiter is not allowed; platform staff need the right permission; files must be allowed types.
    $waiter = User::factory()->make();
    $waiter->tenant_id = Tenant::query()->where('public_id', $bid)->value('id');
    $waiter->role = 'waiter';
    $waiter->save();
    $this->getJson('/api/v1/dashboard/help/tickets', ['Authorization' => 'Bearer '.$waiter->createToken('t')->plainTextToken])->assertForbidden();
    $this->getJson('/api/v1/platform/support/tickets', staffWith(['restaurants.view'], 'a@dineflow.test'))->assertForbidden();
    $viewer = staffWith(['support.view'], 'v@dineflow.test');
    $this->getJson('/api/v1/platform/support/tickets', $viewer)->assertOk();
    $this->postJson("/api/v1/platform/support/tickets/$id/messages", ['body' => 'x'], $viewer)->assertForbidden();
    $this->getJson('/api/v1/platform/support/tickets', $a)->assertForbidden();
    $this->post('/api/v1/dashboard/help/tickets', ticketBody() + ['attachments' => [UploadedFile::fake()->create('virus.exe', 1)]], $b + ['Accept' => 'application/json'])->assertUnprocessable();
    $this->postJson('/api/v1/dashboard/help/tickets', ticketBody(['category' => 'sales']), $b)->assertUnprocessable();
});

/** A restaurant on a plan: returns [owner headers, restaurant id, staff headers, plans]. */
function subscribed(string $interval = 'month'): array
{
    $staff = platformHeaders();
    $small = newPlan($staff, 'small', ['month' => 100000, 'quarter' => 270000]);
    $big = newPlan($staff, 'big', ['month' => 300000, 'quarter' => 800000]);
    [$owner, $rid] = ownerWithId('Alpha Grill');
    test()->postJson('/api/v1/platform/subscriptions', ['restaurant' => $rid, 'plan_id' => $small, 'interval' => $interval], $staff)->assertCreated();
    // The first invoice is settled so the restaurant starts in good standing.
    $first = (string) DB::table('platform_invoices')->value('public_id');
    test()->postJson("/api/v1/platform/invoices/$first/payments", ['amount_minor' => 100000, 'method' => 'cash'], $staff)->assertCreated();

    return [$owner, $rid, $staff, ['small' => $small, 'big' => $big]];
}

it('does not change a subscription until the invoice is paid and staff process the request', function () {
    [$owner, $rid, $staff, $plans] = subscribed();
    $this->travel(1)->minutes(); // the upgrade starts a new period later than the first one
    $this->getJson('/api/v1/dashboard/help/subscription', $owner)->assertOk()->assertJsonPath('data.subscription.plan', 'Small')->assertJsonPath('data.open_request', null);

    // Direction is checked: a cheaper plan is not an upgrade.
    $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'upgrade', 'plan_id' => $plans['small'], 'interval' => 'month'], $owner)->assertUnprocessable();
    $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'downgrade', 'plan_id' => $plans['big'], 'interval' => 'month'], $owner)->assertUnprocessable();
    $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'custom', 'details' => 'short'], $owner)->assertUnprocessable();
    $req = $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'upgrade', 'plan_id' => $plans['big'], 'interval' => 'month'], $owner)->assertCreated()->assertJsonPath('data.status', 'pending')->json('data');
    $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'renewal'], $owner)->assertUnprocessable(); // one open request at a time
    $this->getJson('/api/v1/platform/notifications', $staff)->assertJsonPath('data.0.kind', 'request_new');

    // Submitting changed nothing, and approving is not enough either.
    $sub = fn () => DB::table('platform_subscriptions')->first();
    expect($sub()->plan_name)->toBe('Small');
    $url = '/api/v1/platform/support/requests/'.$req['id'];
    $this->postJson("$url/process", [], $staff)->assertUnprocessable();
    $this->postJson("$url/clarify", ['message' => 'Is this for all branches?'], $staff)->assertOk()->assertJsonPath('data.status', 'clarification');
    $this->postJson('/api/v1/dashboard/help/requests/'.$req['id'].'/reply', ['body' => 'Yes, just one branch.'], $owner)->assertOk()->assertJsonPath('data.status', 'pending');
    $approved = $this->postJson("$url/approve", ['note' => 'Welcome to Big', 'credit_minor' => 20000], $staff)->assertOk()->assertJsonPath('data.status', 'awaiting_payment');
    expect($approved->json('data.invoice.total_minor'))->toBe(280000)->and($approved->json('data.approved_price_minor'))->toBe(300000)->and($sub()->plan_name)->toBe('Small');
    $this->postJson("$url/process", [], $staff)->assertUnprocessable();
    $this->getJson('/api/v1/dashboard/help/requests/'.$req['id'], $owner)->assertOk()->assertJsonPath('data.invoice.balance_minor', 280000);

    // Part payment is not confirmation. The full payment is.
    $invoice = $approved->json('data.invoice.id');
    $this->postJson("/api/v1/platform/invoices/$invoice/payments", ['amount_minor' => 100000, 'method' => 'bank'], $staff)->assertCreated();
    $this->postJson("$url/process", [], $staff)->assertUnprocessable();
    $this->getJson("$url", $staff)->assertJsonPath('data.status', 'awaiting_payment');
    $this->postJson("/api/v1/platform/invoices/$invoice/payments", ['amount_minor' => 180000, 'method' => 'bank'], $staff)->assertCreated();
    $this->getJson("$url", $staff)->assertJsonPath('data.status', 'payment_confirmed')->assertJsonPath('data.can_process', true);
    expect($sub()->plan_name)->toBe('Small');
    $this->getJson('/api/v1/dashboard/help/notifications', $owner)->assertJsonPath('data.0.kind', 'request_paid');

    $this->postJson("$url/process", [], $staff)->assertOk()->assertJsonPath('data.status', 'completed');
    expect($sub()->plan_name)->toBe('Big')->and((int) $sub()->price_minor)->toBe(300000)->and($sub()->status)->toBe('active')
        ->and((int) DB::table('platform_invoices')->where('public_id', $invoice)->value('subscription_id'))->toBe((int) $sub()->id);
    $this->postJson("$url/process", [], $staff)->assertUnprocessable();
    $this->getJson('/api/v1/dashboard/help/subscription', $owner)->assertJsonPath('data.subscription.plan', 'Big')->assertJsonPath('data.history.0.type', 'upgraded');
    foreach (['subscription_request_approved', 'subscription_request_processed', 'payment_recorded'] as $action) {
        expect(DB::table('platform_audit_logs')->where('action', $action)->count())->toBeGreaterThan(0);
    }
});

it('renews on request without a second invoice for the same period, and lets a request be rejected or withdrawn', function () {
    [$owner, , $staff] = subscribed();
    $end = DB::table('platform_subscriptions')->value('current_period_end');
    $req = $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'renewal'], $owner)->assertCreated()->json('data');
    $url = '/api/v1/platform/support/requests/'.$req['id'];
    $this->postJson("$url/approve", [], $staff)->assertOk()->assertJsonPath('data.invoice.total_minor', 100000);
    $invoice = $this->getJson($url, $staff)->json('data.invoice.id');
    expect(DB::table('platform_invoices')->where('kind', 'subscription')->where('status', '<>', 'void')->count())->toBe(2);
    $this->postJson("/api/v1/platform/invoices/$invoice/payments", ['amount_minor' => 100000, 'method' => 'cash'], $staff)->assertCreated();
    $this->postJson("$url/process", [], $staff)->assertOk();
    expect(DB::table('platform_subscriptions')->value('current_period_start'))->toBe($end)
        ->and(DB::table('platform_invoices')->where('kind', 'subscription')->where('status', '<>', 'void')->count())->toBe(2);

    // Reject voids the unpaid invoice; withdrawing does too.
    $second = $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'custom', 'details' => 'Ten tables more please, with a discount.'], $owner)->assertCreated()->json('data');
    $this->postJson('/api/v1/platform/support/requests/'.$second['id'].'/approve', ['plan_id' => DB::table('platform_plans')->value('id'), 'interval' => 'month'], $staff)->assertOk();
    $this->postJson('/api/v1/platform/support/requests/'.$second['id'].'/reject', ['reason' => 'Not possible right now'], $staff)->assertOk()->assertJsonPath('data.status', 'rejected');
    expect(DB::table('platform_invoices')->where('status', 'void')->count())->toBe(1);
    $third = $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'renewal'], $owner)->assertCreated()->json('data');
    $this->postJson('/api/v1/dashboard/help/requests/'.$third['id'].'/withdraw', [], $owner)->assertOk()->assertJsonPath('data.status', 'withdrawn');
    $this->postJson('/api/v1/platform/support/requests/'.$third['id'].'/approve', [], $staff)->assertUnprocessable();
});

it('keeps subscription requests apart between restaurants and behind permissions', function () {
    [$a, , $staff, $plans] = subscribed();
    [$b] = ownerWithId('Beta Kitchen');
    $req = $this->postJson('/api/v1/dashboard/help/requests', ['type' => 'upgrade', 'plan_id' => $plans['big'], 'interval' => 'month'], $a)->assertCreated()->json('data');

    $this->getJson('/api/v1/dashboard/help/requests', $b)->assertOk()->assertJsonCount(0, 'data');
    $this->getJson('/api/v1/dashboard/help/requests/'.$req['id'], $b)->assertNotFound();
    $this->postJson('/api/v1/dashboard/help/requests/'.$req['id'].'/withdraw', [], $b)->assertNotFound();
    $this->postJson('/api/v1/dashboard/help/requests/'.$req['id'].'/reply', ['body' => 'x'], $b)->assertNotFound();
    $this->getJson('/api/v1/dashboard/help/subscription', $b)->assertOk()->assertJsonPath('data.subscription', null);

    $viewer = staffWith(['requests.view'], 'rv@dineflow.test');
    $this->getJson('/api/v1/platform/support/requests', $viewer)->assertOk()->assertJsonCount(1, 'data');
    $this->postJson('/api/v1/platform/support/requests/'.$req['id'].'/approve', [], $viewer)->assertForbidden();
    $this->getJson('/api/v1/platform/support/requests', $a)->assertForbidden();
    // Staff without request access get no request notifications.
    $this->getJson('/api/v1/platform/notifications', staffWith(['support.view'], 'sv@dineflow.test'))->assertJsonCount(0, 'data');
    expect($staff)->not->toBeEmpty();
});
