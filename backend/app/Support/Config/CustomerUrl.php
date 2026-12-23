<?php

namespace App\Support\Config;

use Illuminate\Http\Request;

/**
 * Base address of the guest app, used in QR links and payment return links.
 *
 * An address set on purpose (CUSTOMER_APP_URL) always wins. Only while it still points at "localhost"
 * (local development) is it swapped for this computer's network address, so a phone on the same Wi-Fi can
 * open the codes: first LAN_HOST, else the address the staff screen was opened on, if it is a private one.
 */
final class CustomerUrl
{
    public static function base(?Request $request = null): string
    {
        // A public https address set for a tunnel wins over everything: QR codes then work from any network.
        $public = rtrim((string) config('dineflow.public_guest_url'), '/');
        if (self::isPublicHttps($public)) {
            return $public;
        }

        $configured = rtrim((string) config('dineflow.customer_url'), '/');
        $parts = parse_url($configured) ?: [];
        $host = (string) ($parts['host'] ?? '');
        if (! in_array($host, ['localhost', '127.0.0.1', '::1'], true)) {
            return $configured;
        }

        $lan = trim((string) config('dineflow.lan_host'));
        if ($lan === '' && $request !== null && self::isPrivate($request->getHost())) {
            $lan = $request->getHost();
        }
        if ($lan === '' || ! self::isPrivate($lan)) {
            return $configured;
        }

        return ($parts['scheme'] ?? 'http').'://'.$lan.(isset($parts['port']) ? ':'.$parts['port'] : '');
    }

    /** Only an https address on a real host name: never an IP, localhost or a plain http address. */
    public static function isPublicHttps(string $url): bool
    {
        $parts = parse_url($url) ?: [];

        return ($parts['scheme'] ?? '') === 'https' && ! empty($parts['host']) && filter_var($parts['host'], FILTER_VALIDATE_IP) === false
            && $parts['host'] !== 'localhost' && ! isset($parts['user']);
    }

    /** A private network address (10.x, 172.16-31.x, 192.168.x) or a ".local" name; never a public host. */
    public static function isPrivate(string $host): bool
    {
        if (filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            return filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE) === false
                && ! str_starts_with($host, '127.');
        }

        return (bool) preg_match('/^[a-z0-9-]+\.local$/i', $host);
    }
}
