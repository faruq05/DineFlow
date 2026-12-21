<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Response;

/**
 * Internal routes used by the AI service. Every request must carry an HMAC signature over
 * method, path, timestamp, request id and body hash; it must be under 60 seconds old and
 * its request id may be used only once. Anything else gets 401 and no detail.
 */
class VerifyInternalAi
{
    public const MAX_SKEW = 60;

    public function handle(Request $request, Closure $next): Response
    {
        $secret = (string) config('ai.secret');
        $ts = (string) $request->header('X-Dineflow-Timestamp');
        $id = (string) $request->header('X-Dineflow-Request-Id');
        $signature = (string) $request->header('X-Dineflow-Signature');

        $valid = strlen($secret) >= 32 && $ts !== '' && ctype_digit($ts) && $id !== '' && strlen($id) <= 100 && $signature !== ''
            && abs(now()->timestamp - (int) $ts) <= self::MAX_SKEW
            && hash_equals(self::sign($secret, $request->method(), '/'.ltrim($request->path(), '/'), $ts, $id, $request->getContent()), $signature)
            && Cache::add('ai:replay:'.$id, 1, self::MAX_SKEW * 2);

        abort_unless($valid, 401, 'Unauthorized.');

        return $next($request);
    }

    public static function sign(string $secret, string $method, string $path, string $timestamp, string $requestId, string $body): string
    {
        return hash_hmac('sha256', implode("\n", [strtoupper($method), $path, $timestamp, $requestId, hash('sha256', $body)]), $secret);
    }
}
