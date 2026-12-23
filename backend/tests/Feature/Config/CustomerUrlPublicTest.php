<?php

use App\Support\Config\CustomerUrl;

it('uses a public https tunnel address for QR links only when one is set', function () {
    config(['dineflow.customer_url' => 'http://localhost:5173', 'dineflow.lan_host' => '192.168.0.176', 'dineflow.public_guest_url' => null]);
    expect(CustomerUrl::base())->toBe('http://192.168.0.176:5173');

    config(['dineflow.public_guest_url' => 'https://quick-guest-test.trycloudflare.com/']);
    expect(CustomerUrl::base())->toBe('https://quick-guest-test.trycloudflare.com');
});

it('refuses a public override that is not a real https host', function (string $url) {
    config(['dineflow.customer_url' => 'http://localhost:5173', 'dineflow.lan_host' => '', 'dineflow.public_guest_url' => $url]);
    expect(CustomerUrl::base())->toBe('http://localhost:5173');
})->with(['http://quick.trycloudflare.com', 'https://203.0.113.7', 'https://localhost', 'https://user:pw@quick.trycloudflare.com']);

it('never overrides a customer URL that was set on purpose', function () {
    config(['dineflow.customer_url' => 'https://order.example.com', 'dineflow.public_guest_url' => 'https://quick.trycloudflare.com']);
    expect(CustomerUrl::base())->toBe('https://quick.trycloudflare.com');
});
