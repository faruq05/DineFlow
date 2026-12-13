<?php

use App\Support\Idempotency\Idempotency;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpException;

function withKey(?string $key): Request
{
    $request = Request::create('/', 'POST');
    if ($key !== null) {
        $request->headers->set('Idempotency-Key', $key);
    }

    return $request;
}

it('accepts a well formed Idempotency-Key', function () {
    expect(Idempotency::key(withKey('order-00000001')))->toBe('order-00000001');
});

it('refuses a missing or malformed Idempotency-Key', function (?string $key) {
    expect(fn () => Idempotency::key(withKey($key)))->toThrow(HttpException::class, 'Idempotency-Key header is required.');
})->with([null, '', 'short', 'has space 123', str_repeat('a', 101), "trailing-newline\n"]);
