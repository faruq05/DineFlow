<?php

namespace App\Modules\Assistant;

use App\Modules\Assistant\Models\AssistantConversation;
use App\Modules\Assistant\Models\AssistantMessage;
use Illuminate\Support\Collection;

/**
 * A stored message as the chat shows it. Cards are built from the menu now, so price and availability
 * are never the model's words; a confirm button appears only while its proposal is still pending.
 */
class MessagePayload
{
    public function __construct(private Tools $tools, private CartActions $cart) {}

    /** @param Collection<int, AssistantMessage> $messages @return list<array<string, mixed>> */
    public function list(?AssistantConversation $conversation, Collection $messages): array
    {
        if ($conversation === null) {
            return [];
        }
        $dishes = array_column($this->tools->dishes(), null, 'id');
        $last = $messages->last()?->id;

        return $messages->map(fn (AssistantMessage $m) => $this->build($conversation, $m, $dishes, $m->id === $last))->values()->all();
    }

    /** @return array<string, mixed> */
    public function one(AssistantConversation $conversation, AssistantMessage $message): array
    {
        return $this->build($conversation, $message, array_column($this->tools->dishes(), null, 'id'), true);
    }

    /** @return array<string, mixed> */
    private function build(AssistantConversation $c, AssistantMessage $m, array $dishes, bool $latest): array
    {
        $ids = collect($m->blocks ?? [])->where('type', 'cards')->pluck('item_ids')->flatten()->all();
        $pending = $latest && $m->role === 'assistant' ? $c->pending : null;

        return [
            'id' => $m->id, 'role' => $m->role, 'text' => $m->text,
            'cards' => array_values(array_filter(array_map(fn ($id) => $dishes[$id] ?? null, $ids))),
            'action' => $pending !== null && $pending['expires_at'] >= now()->timestamp ? ['id' => $pending['id'], 'summary' => $this->cart->describe($pending)] : null,
            'created_at' => $m->created_at?->toIso8601String(),
        ];
    }
}
