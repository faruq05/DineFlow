<?php

namespace App\Modules\Assistant;

use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use App\Modules\Assistant\Models\AssistantUsage;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Ai\AiClient;
use App\Support\Tenancy\TenantContext;
use Illuminate\Support\Str;

/**
 * Long chats: the older messages are condensed after the reply has gone out, so nobody waits.
 * Preferences, rejections and suggestions are kept in memory separately and cannot be lost here.
 * Uses the same configured provider and model as a turn, so never a paid one by itself.
 */
class Summarizer
{
    private const KEEP = 10;

    private const WHEN_OVER = 16;

    public function __construct(private TenantContext $context, private AiClient $ai) {}

    public function later(AssistantConversation $conversation): void
    {
        if ($this->unsummarised($conversation)->count() <= self::WHEN_OVER) {
            return;
        }
        $tenantId = $this->context->get()->id;
        $id = $conversation->id;
        dispatch(function () use ($tenantId, $id) {
            app(TenantContext::class)->set(Tenant::query()->findOrFail($tenantId));
            app(self::class)->run(AssistantConversation::query()->findOrFail($id));
        })->afterResponse();
    }

    public function run(AssistantConversation $conversation): void
    {
        $rows = $this->unsummarised($conversation)->orderBy('id')->get();
        if ($rows->count() <= self::WHEN_OVER) {
            return;
        }
        $old = $rows->slice(0, $rows->count() - self::KEEP)->take(40)->values();
        $started = microtime(true);
        $result = $this->ai->summarize([
            'previous' => (string) $conversation->summary,
            'messages' => $old->map(fn ($m) => ['role' => $m->role, 'text' => Str::limit($m->text, 600, '')])->all(),
        ]);
        AssistantUsage::create([
            'conversation_id' => $conversation->id, 'purpose' => 'summary', 'is_test' => $conversation->isPlayground(),
            'latency_ms' => (int) round((microtime(true) - $started) * 1000), 'status' => $result['ok'] ? 'ok' : $result['kind'],
            'provider' => $result['usage']['provider'] ?? null, 'model' => $result['usage']['model'] ?? null,
            'input_tokens' => (int) ($result['usage']['inputTokens'] ?? 0), 'output_tokens' => (int) ($result['usage']['outputTokens'] ?? 0), 'tokens_estimated' => (bool) ($result['usage']['estimated'] ?? false),
        ]);
        // On failure nothing moves: a later turn tries again.
        if ($result['ok'] && $result['text'] !== '') {
            $conversation->update(['summary' => Str::limit($result['text'], 1200, ''), 'summary_upto_id' => $old->last()->id]);
        }
    }

    private function unsummarised(AssistantConversation $c)
    {
        return AssistantMessage::query()->where('conversation_id', $c->id)->where('id', '>', (int) $c->summary_upto_id);
    }
}
