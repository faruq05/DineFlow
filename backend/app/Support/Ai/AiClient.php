<?php

namespace App\Support\Ai;

use App\Http\Middleware\VerifyInternalAi;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/** Calls the Node AI service for one turn. Returns a result or a typed failure; never throws. */
class AiClient
{
    public function __construct(private CircuitBreaker $breaker) {}

    /**
     * Condenses older messages of one conversation.
     *
     * @param  array<string, mixed>  $payload
     * @return array{ok: bool, kind?: string, text?: string, usage?: array<string, mixed>}
     */
    public function summarize(array $payload): array
    {
        if (! config('ai.enabled') || strlen((string) config('ai.secret')) < 32 || $this->breaker->isOpen()) {
            return ['ok' => false, 'kind' => 'unavailable'];
        }
        $path = '/internal/ai/summarize';
        $ts = (string) time();
        $id = (string) Str::uuid();
        $body = json_encode($payload);
        try {
            $res = Http::timeout((int) config('ai.turn_timeout_seconds'))->connectTimeout(3)
                ->withHeaders(['X-Dineflow-Timestamp' => $ts, 'X-Dineflow-Request-Id' => $id, 'X-Dineflow-Signature' => VerifyInternalAi::sign((string) config('ai.secret'), 'POST', $path, $ts, $id, $body)])
                ->withBody($body, 'application/json')->post(rtrim((string) config('ai.url'), '/').$path);
        } catch (ConnectionException) {
            return ['ok' => false, 'kind' => 'timeout'];
        }
        if (! $res->successful() || ! is_string($res->json('text'))) {
            return ['ok' => false, 'kind' => $res->json('kind') === 'quota' ? 'quota' : 'error'];
        }

        return ['ok' => true, 'text' => $res->json('text'), 'usage' => (array) $res->json('usage', [])];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{ok: true, text: string, usage: array<string, mixed>, tool_calls: list<array<string, mixed>>}|array{ok: false, kind: string, detail?: string}
     */
    public function turn(array $payload): array
    {
        if (! config('ai.enabled') || strlen((string) config('ai.secret')) < 32) {
            return ['ok' => false, 'kind' => 'unavailable'];
        }
        if ($this->breaker->isOpen()) {
            return ['ok' => false, 'kind' => 'breaker_open'];
        }

        $body = json_encode($payload);
        // One retry, only when the connection itself failed. Timeouts and quota errors are not retried.
        for ($attempt = 1; ; $attempt++) {
            $path = '/internal/ai/turn';
            $ts = (string) time();
            $id = (string) Str::uuid();
            try {
                $res = Http::timeout((int) config('ai.turn_timeout_seconds'))->connectTimeout(3)
                    ->withHeaders([
                        'X-Dineflow-Timestamp' => $ts,
                        'X-Dineflow-Request-Id' => $id,
                        'X-Dineflow-Signature' => VerifyInternalAi::sign((string) config('ai.secret'), 'POST', $path, $ts, $id, $body),
                    ])->withBody($body, 'application/json')->post(rtrim((string) config('ai.url'), '/').$path);
            } catch (ConnectionException $e) {
                if ($attempt === 1 && ! str_contains($e->getMessage(), 'timed out')) {
                    continue;
                }
                $this->breaker->failure();

                return ['ok' => false, 'kind' => str_contains($e->getMessage(), 'timed out') ? 'timeout' : 'unavailable'];
            }

            if ($res->successful() && is_string($res->json('text'))) {
                $this->breaker->success();

                return ['ok' => true, 'text' => $res->json('text'), 'usage' => (array) $res->json('usage', []), 'tool_calls' => (array) $res->json('toolCalls', [])];
            }

            $this->breaker->failure();
            $kind = (string) $res->json('kind');

            return ['ok' => false, 'kind' => $kind === 'quota' ? 'quota' : ($res->status() === 503 ? 'unavailable' : 'error'), 'detail' => (string) $res->json('detail')];
        }
    }
}
