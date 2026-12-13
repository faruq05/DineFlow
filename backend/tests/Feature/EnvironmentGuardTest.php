<?php

use App\Support\Config\EnvironmentGuard;

$good = ['key' => 'base64:abc', 'debug' => false, 'db_password' => 'secret', 'customer_url' => 'https://order.example.com', 'dashboard_url' => 'https://staff.example.com'];

it('accepts a complete production setup', function () use ($good) {
    EnvironmentGuard::assertProductionReady('production', $good);
})->throwsNoExceptions();

it('names every unsafe production setting', function () use ($good) {
    EnvironmentGuard::assertProductionReady('production', ['debug' => true, 'customer_url' => 'http://localhost:5173'] + $good);
})->throws(RuntimeException::class, 'APP_DEBUG must be false; CUSTOMER_APP_URL');

it('leaves other environments alone', function () {
    EnvironmentGuard::assertProductionReady('local', ['key' => null, 'debug' => true, 'db_password' => null, 'customer_url' => null, 'dashboard_url' => null]);
})->throwsNoExceptions();
