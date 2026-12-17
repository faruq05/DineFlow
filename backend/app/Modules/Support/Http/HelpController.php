<?php

namespace App\Modules\Support\Http;

use App\Http\Controllers\Controller;
use App\Modules\Support\Files;
use App\Modules\Support\Models\SupportAttachment;
use App\Modules\Support\Models\SupportMessage;
use App\Modules\Support\Models\SupportTicket;
use App\Modules\Support\Notifier;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * The restaurant's side of support: raise a ticket, follow the conversation, close it.
 * Owner only. Every query is scoped to the signed-in restaurant, and DineFlow's internal notes never leave the server.
 */
class HelpController extends Controller
{
    public function __construct(private TenantContext $context) {}

    public function index(Request $request): JsonResponse
    {
        $q = SupportTicket::query()->orderByDesc('last_activity_at');
        if ($status = $request->query('status')) {
            $q->where('status', $status);
        }

        return response()->json(['data' => $q->limit(200)->get()->map(fn (SupportTicket $t) => $this->summary($t))->all(), 'categories' => SupportTicket::CATEGORIES]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'category' => ['required', Rule::in(SupportTicket::CATEGORIES)],
            'subject' => ['required', 'string', 'min:3', 'max:160'],
            'body' => ['required', 'string', 'min:5', 'max:5000'],
        ] + Files::rules());
        $user = $request->user();

        $ticket = DB::transaction(function () use ($data, $user, $request) {
            $ticket = SupportTicket::query()->create([
                'public_id' => (string) Str::ulid(), 'number' => Notifier::number('support_tickets', 'T'), 'created_by' => $user->id,
                'category' => $data['category'], 'subject' => $data['subject'], 'status' => 'open', 'priority' => 'normal', 'last_activity_at' => now(),
            ]);
            $message = SupportMessage::query()->create(['ticket_id' => $ticket->id, 'author_side' => 'restaurant', 'author_name' => $user->name, 'body' => $data['body'], 'internal' => false]);
            Files::save($request, $message->id, $ticket->tenant_id);
            Notifier::platform('support.view', 'ticket_new', "New ticket {$ticket->number}: {$ticket->subject}", '/support/tickets/'.$ticket->public_id, $ticket->tenant_id);

            return $ticket;
        });

        return response()->json(['data' => $this->detail($ticket)], 201);
    }

    public function show(string $ticket): JsonResponse
    {
        return response()->json(['data' => $this->detail($this->find($ticket))]);
    }

    public function reply(Request $request, string $ticket): JsonResponse
    {
        $t = $this->find($ticket);
        abort_if($t->status === 'closed', 422, 'This ticket is closed. Reopen it to reply.');
        $data = $request->validate(['body' => ['required', 'string', 'min:1', 'max:5000']] + Files::rules());
        $user = $request->user();

        DB::transaction(function () use ($t, $data, $user, $request) {
            $message = SupportMessage::query()->create(['ticket_id' => $t->id, 'author_side' => 'restaurant', 'author_name' => $user->name, 'body' => $data['body'], 'internal' => false]);
            Files::save($request, $message->id, $t->tenant_id);
            // An answer to DineFlow puts the ticket back in their queue.
            $status = match ($t->status) {
                'resolved' => 'open',
                'waiting_restaurant' => 'in_progress',
                default => $t->status,
            };
            $t->update(['status' => $status, 'closed_at' => null, 'last_activity_at' => now()]);
            Notifier::platform('support.view', 'ticket_reply', "Reply on {$t->number}: {$t->subject}", '/support/tickets/'.$t->public_id, $t->tenant_id);
        });

        return response()->json(['data' => $this->detail($t->refresh())], 201);
    }

    public function close(string $ticket): JsonResponse
    {
        $t = $this->find($ticket);
        if ($t->status !== 'closed') {
            $t->update(['status' => 'closed', 'closed_at' => now(), 'last_activity_at' => now()]);
            Notifier::platform('support.view', 'ticket_closed', "{$t->number} was closed by the restaurant", '/support/tickets/'.$t->public_id, $t->tenant_id);
        }

        return response()->json(['data' => $this->detail($t->refresh())]);
    }

    /** A closed ticket can be reopened for 14 days; after that, raise a new one. */
    public function reopen(string $ticket): JsonResponse
    {
        $t = $this->find($ticket);
        abort_unless($t->status === 'closed', 422, 'This ticket is not closed.');
        abort_if($t->closed_at !== null && $t->closed_at->lt(now()->subDays(14)), 422, 'This ticket was closed more than 14 days ago. Please raise a new one.');
        $t->update(['status' => 'open', 'closed_at' => null, 'last_activity_at' => now()]);
        Notifier::platform('support.view', 'ticket_reopened', "{$t->number} was reopened", '/support/tickets/'.$t->public_id, $t->tenant_id);

        return response()->json(['data' => $this->detail($t->refresh())]);
    }

    public function attachment(string $attachment): StreamedResponse
    {
        $file = SupportAttachment::query()->findOrFail($attachment);
        $message = SupportMessage::query()->findOrFail($file->message_id);
        abort_if($message->internal, 404);

        return Files::download($file->path, $file->name);
    }

    public function notifications(): JsonResponse
    {
        $rows = DB::table('notifications')->where('audience', 'restaurant')->where('tenant_id', $this->context->requireId())->orderByDesc('id')->limit(30)->get();

        return response()->json(['data' => $rows->map(fn ($n) => ['id' => (int) $n->id, 'kind' => $n->kind, 'title' => $n->title, 'link' => $n->link, 'read' => $n->read_at !== null, 'at' => $n->created_at])->all(),
            'unread' => DB::table('notifications')->where('audience', 'restaurant')->where('tenant_id', $this->context->requireId())->whereNull('read_at')->count()]);
    }

    public function readNotifications(): JsonResponse
    {
        DB::table('notifications')->where('audience', 'restaurant')->where('tenant_id', $this->context->requireId())->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json(['ok' => true]);
    }

    private function find(string $publicId): SupportTicket
    {
        return SupportTicket::query()->where('public_id', $publicId)->firstOrFail();
    }

    /** @return array<string, mixed> */
    private function summary(SupportTicket $t): array
    {
        return ['id' => $t->public_id, 'number' => $t->number, 'category' => $t->category, 'subject' => $t->subject, 'status' => $t->status,
            'created_at' => $t->created_at, 'last_activity_at' => $t->last_activity_at, 'closed_at' => $t->closed_at];
    }

    /** @return array<string, mixed> */
    private function detail(SupportTicket $t): array
    {
        $messages = SupportMessage::query()->where('ticket_id', $t->id)->where('internal', false)->with('attachments')->orderBy('id')->get();

        return $this->summary($t) + ['messages' => $messages->map(fn (SupportMessage $m) => [
            'id' => $m->id, 'side' => $m->author_side, 'author' => $m->author_side === 'platform' ? 'DineFlow support' : $m->author_name, 'body' => $m->body, 'at' => $m->created_at,
            'attachments' => $m->attachments->map(fn (SupportAttachment $a) => ['id' => $a->id, 'name' => $a->name, 'size' => $a->size, 'mime' => $a->mime])->all(),
        ])->all()];
    }
}
