<?php

namespace App\Support\Ai;

use App\Http\Middleware\VerifyInternalAi;
use GuzzleHttp\Psr7\Utils;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/** Calls the Node AI service for one turn. Returns a result or a typed failure; never throws. */
class AiClient
{
    public function __construct(private CircuitBreaker $breaker, private AiOverrides $overrides) {}

    /**
     * What the AI service is set up with: defaults, free models and which keys its environment holds. No secrets.
     *
     * @return array{provider: string, fallback: ?string, models: array<string, string>, strongModel: ?string, free: array<string, list<string>>, allowPaid: bool, keys: array<string, bool>}|null
     */
    public function status(): ?array
    {
        if (! config('ai.enabled') || strlen((string) config('ai.secret')) < 32) {
            return null;
        }
        try {
            $res = $this->post('/internal/ai/status', '{}', ['timeout' => 5]);
        } catch (ConnectionException) {
            return null;
        }

        return $res->successful() && is_string($res->json('provider')) ? $res->json() : null;
    }

    private function switchedOn(): bool
    {
        return config('ai.enabled') && strlen((string) config('ai.secret')) >= 32 && ! $this->overrides->disabled();
    }

    /**
     * One small call that proves a registry entry works.
     *
     * @param  array<string, mixed>  $entry
     * @return array{ok: bool, latencyMs?: int, reply?: string, error?: string}
     */
    public function test(array $entry): array
    {
        if (! config('ai.enabled') || strlen((string) config('ai.secret')) < 32) {
            return ['ok' => false, 'error' => 'The AI service is not set up.'];
        }
        try {
            $res = $this->post('/internal/ai/test', (string) json_encode($entry));
        } catch (ConnectionException) {
            return ['ok' => false, 'error' => 'The AI service is not reachable.'];
        }

        return $res->successful() && is_bool($res->json('ok')) ? $res->json() : ['ok' => false, 'error' => 'The AI service refused the test.'];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function managed(array $payload): array
    {
        $ai = $this->overrides->current();

        return $ai === [] ? $payload : $payload + ['ai' => $ai];
    }

    /**
     * Condenses older messages of one conversation.
     *
     * @param  array<string, mixed>  $payload
     * @return array{ok: bool, kind?: string, text?: string, usage?: array<string, mixed>}
     */
    public function summarize(array $payload): array
    {
        if (! $this->switchedOn() || $this->breaker->isOpen()) {
            return ['ok' => false, 'kind' => 'unavailable'];
        }
        try {
            $res = $this->post('/internal/ai/summarize', (string) json_encode($this->managed($payload)));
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
     * @return array{ok: true, text: string, usage: array<string, mixed>, tool_calls: list<array<string, mixed>>, timing: array<string, mixed>}|array{ok: false, kind: string, detail?: string}
     */
    public function turn(array $payload): array
    {
        if (! $this->switchedOn()) {
            return ['ok' => false, 'kind' => 'unavailable'];
        }
        if ($this->breaker->isOpen()) {
            return ['ok' => false, 'kind' => 'breaker_open'];
        }

        $body = (string) json_encode($this->managed($payload));
        // One retry, only when the connection itself failed. Timeouts and quota errors are not retried.
        for ($attempt = 1; ; $attempt++) {
            try {
                $res = $this->post('/internal/ai/turn', $body);
            } catch (ConnectionException $e) {
                if ($attempt === 1 && ! str_contains($e->getMessage(), 'timed out')) {
                    continue;
                }
                $this->breaker->failure();

                return ['ok' => false, 'kind' => str_contains($e->getMessage(), 'timed out') ? 'timeout' : 'unavailable'];
            }

            if ($res->successful() && is_string($res->json('text'))) {
                $this->breaker->success();

                return ['ok' => true, 'text' => $res->json('text'), 'usage' => (array) $res->json('usage', []), 'tool_calls' => (array) $res->json('toolCalls', []), 'timing' => (array) $res->json('timing', [])];
            }

            $this->breaker->failure();
            $kind = (string) $res->json('kind');

            return ['ok' => false, 'kind' => $kind === 'quota' ? 'quota' : ($res->status() === 503 ? 'unavailable' : 'error'), 'detail' => (string) $res->json('detail')];
        }
    }

    /**
     * A turn whose text arrives as the model writes it. Each piece goes to $onDelta, which returns
     * false when nobody is waiting any more; closing the connection then stops the model too.
     *
     * @param  array<string, mixed>  $payload
     * @param  \Closure(string): bool  $onDelta
     * @return array{ok: true, text: string, usage: array<string, mixed>, tool_calls: list<array<string, mixed>>, timing: array<string, mixed>}|array{ok: false, kind: string, detail?: string}
     */
    public function stream(array $payload, \Closure $onDelta): array
    {
        if (! $this->switchedOn()) {
            return ['ok' => false, 'kind' => 'unavailable'];
        }
        if ($this->breaker->isOpen()) {
            return ['ok' => false, 'kind' => 'breaker_open'];
        }
        $limit = (int) config('ai.turn_timeout_seconds');
        $deadline = microtime(true) + $limit;
        try {
            $res = $this->post('/internal/ai/turn', (string) json_encode($this->managed($payload) + ['stream' => true]), ['stream' => true, 'read_timeout' => $limit]);
            if (! $res->successful()) {
                $this->breaker->failure();

                return ['ok' => false, 'kind' => $res->json('kind') === 'quota' ? 'quota' : 'error', 'detail' => (string) $res->json('detail')];
            }
            $body = $res->toPsrResponse()->getBody();
            while (! $body->eof() && microtime(true) < $deadline) {
                $line = json_decode(Utils::readLine($body), true);
                if (! is_array($line)) {
                    continue;
                }
                if ($line['t'] === 'delta' || $line['t'] === 'tool') {
                    if (! $onDelta($line['t'] === 'delta' ? (string) $line['text'] : '')) {
                        $body->close();

                        return ['ok' => false, 'kind' => 'cancelled'];
                    }

                    continue;
                }
                if ($line['t'] === 'done') {
                    $this->breaker->success();

                    return ['ok' => true, 'text' => (string) $line['text'], 'usage' => (array) ($line['usage'] ?? []), 'tool_calls' => (array) ($line['toolCalls'] ?? []), 'timing' => (array) ($line['timing'] ?? [])];
                }
                $this->breaker->failure();
                $kind = (string) ($line['kind'] ?? '');

                return ['ok' => false, 'kind' => $kind === 'quota' ? 'quota' : 'unavailable', 'detail' => (string) ($line['detail'] ?? '')];
            }
        } catch (ConnectionException|\RuntimeException $e) {
            $this->breaker->failure();

            return ['ok' => false, 'kind' => str_contains($e->getMessage(), 'timed out') ? 'timeout' : 'unavailable'];
        }
        // The connection ended without "done": the reply is incomplete and must not count.
        $this->breaker->failure();

        return ['ok' => false, 'kind' => microtime(true) < $deadline ? 'error' : 'timeout', 'detail' => 'the reply stopped before it was complete'];
    }

    /** @param array<string, mixed> $options */
    private function post(string $path, string $body, array $options = []): Response
    {
        $ts = (string) time();
        $id = (string) Str::uuid();

        return Http::timeout((int) config('ai.turn_timeout_seconds'))->connectTimeout(3)->withOptions($options)
            ->withHeaders([
                'X-Dineflow-Timestamp' => $ts,
                'X-Dineflow-Request-Id' => $id,
                'X-Dineflow-Signature' => VerifyInternalAi::sign((string) config('ai.secret'), 'POST', $path, $ts, $id, $body),
            ])->withBody($body, 'application/json')->post(rtrim((string) config('ai.url'), '/').$path);
    }
}
