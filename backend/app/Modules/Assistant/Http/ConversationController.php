<?php

namespace App\Modules\Assistant\Http;

use App\Http\Controllers\Controller;
use App\Modules\Assistant\Models\AssistantAccessLog;
use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use App\Modules\QRManagement\Models\DiningTable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Owner only: guest chats without identity (table and time only, numbers and addresses blanked).
 * Every list, view and delete is logged.
 */
class ConversationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $rows = AssistantConversation::query()->where('kind', 'guest')->orderByDesc('last_active_at')->limit(100)->get();
        $tables = DiningTable::query()->whereIn('id', $rows->pluck('dining_table_id')->filter())->pluck('name', 'id');
        $counts = AssistantMessage::query()->whereIn('conversation_id', $rows->pluck('id'))->selectRaw('conversation_id, count(*) as n')->groupBy('conversation_id')->pluck('n', 'conversation_id');
        $this->log($request, 'list');

        return response()->json(['retention_days' => (int) config('ai.retention_days'), 'data' => $rows->map(fn ($c) => [
            'id' => $c->public_id, 'table' => $tables[$c->dining_table_id] ?? null, 'messages' => (int) ($counts[$c->id] ?? 0),
            'started_at' => $c->created_at?->toIso8601String(), 'last_active_at' => $c->last_active_at?->toIso8601String(),
        ])->all()]);
    }

    public function show(Request $request, string $conversation): JsonResponse
    {
        $c = $this->find($conversation);
        $this->log($request, 'view', $c->public_id);

        return response()->json(['data' => AssistantMessage::query()->where('conversation_id', $c->id)->orderBy('id')->get()->map(fn ($m) => [
            'role' => $m->role, 'text' => self::anonymise($m->text), 'created_at' => $m->created_at?->toIso8601String(),
            'action' => $m->events['action'] ?? null, 'checks' => $m->events['removed'] ?? [],
            'tools' => array_map(fn ($t) => ['name' => $t['name'] ?? '?', 'ok' => (bool) ($t['ok'] ?? false)], $m->events['tools'] ?? []),
        ])->all()]);
    }

    public function destroy(Request $request, string $conversation): JsonResponse
    {
        $c = $this->find($conversation);
        $this->log($request, 'delete', $c->public_id);
        $c->delete();

        return response()->json(null, 204);
    }

    /** Phone numbers and email addresses a guest typed are not shown to anyone. */
    public static function anonymise(string $text): string
    {
        $text = preg_replace('/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/u', '[email]', $text) ?? $text;

        return preg_replace('/(?<![\p{N}.])\+?[\p{Nd}][\p{Nd} \-()]{8,}[\p{Nd}](?![\p{N}.])/u', '[number]', $text) ?? $text;
    }

    private function find(string $publicId): AssistantConversation
    {
        return AssistantConversation::query()->where('kind', 'guest')->where('public_id', $publicId)->firstOrFail();
    }

    private function log(Request $request, string $action, ?string $conversation = null): void
    {
        AssistantAccessLog::create(['user_id' => $request->user()->id, 'action' => $action, 'conversation_public_id' => $conversation]);
    }
}
