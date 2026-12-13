<?php

use App\Models\User;
use App\Support\Mail\EmailProvider;
use Illuminate\Support\Facades\DB;

/** Collects what would have been emailed. */
function fakeEmail(): ArrayObject
{
    $sent = new ArrayObject;
    app()->instance(EmailProvider::class, new class($sent) implements EmailProvider
    {
        public function __construct(private ArrayObject $sent) {}

        public function send(string $to, string $subject, string $text): void
        {
            $this->sent[] = compact('to', 'subject', 'text');
        }
    });

    return $sent;
}

function signUpFor(string $email): string
{
    return test()->postJson('/api/v1/auth/signup', ['restaurant_name' => 'R', 'name' => 'O', 'email' => $email, 'password' => 'old-password-1'])
        ->assertCreated()->json('token');
}

it('emails a one-time link that sets a new password and signs out other devices', function () {
    $sent = fakeEmail();
    $session = signUpFor('owner@example.test');

    $this->postJson('/api/v1/auth/password/forgot', ['email' => 'owner@example.test'])->assertOk();

    expect($sent)->toHaveCount(1)->and($sent[0]['to'])->toBe('owner@example.test')
        ->and($sent[0]['text'])->toContain('http://localhost:5174/reset-password#');
    parse_str(explode("\n", explode('#', $sent[0]['text'])[1])[0], $link);
    // Only a hash of the token is kept.
    expect(DB::table('password_reset_tokens')->value('token'))->not->toBe($link['token']);

    $body = ['email' => $link['email'], 'token' => $link['token'], 'password' => 'brand-new-password'];
    $this->postJson('/api/v1/auth/password/reset', $body)->assertOk();

    $this->postJson('/api/v1/auth/login', ['email' => 'owner@example.test', 'password' => 'brand-new-password'])->assertOk();
    $this->postJson('/api/v1/auth/login', ['email' => 'owner@example.test', 'password' => 'old-password-1'])->assertStatus(422);
    $this->getJson('/api/v1/me', ['Authorization' => "Bearer $session"])->assertUnauthorized();
    // The same link does not work twice.
    $this->postJson('/api/v1/auth/password/reset', ['password' => 'another-password'] + $body)->assertStatus(422);
});

it('answers the same for an unknown email and sends nothing', function () {
    $sent = fakeEmail();

    $this->postJson('/api/v1/auth/password/forgot', ['email' => 'nobody@example.test'])->assertOk();

    expect($sent)->toHaveCount(0);
});

it('sends one email a minute and refuses an expired link', function () {
    $sent = fakeEmail();
    signUpFor('owner@example.test');
    $this->postJson('/api/v1/auth/password/forgot', ['email' => 'owner@example.test'])->assertOk();
    $this->postJson('/api/v1/auth/password/forgot', ['email' => 'owner@example.test'])->assertOk();
    expect($sent)->toHaveCount(1);

    parse_str(explode("\n", explode('#', $sent[0]['text'])[1])[0], $link);
    $this->travel(61)->minutes();
    $this->postJson('/api/v1/auth/password/reset', ['email' => $link['email'], 'token' => $link['token'], 'password' => 'brand-new-password'])
        ->assertStatus(422);
    expect(User::query()->count())->toBe(1);
});
