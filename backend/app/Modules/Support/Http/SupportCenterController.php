<?php

namespace App\Modules\Support\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Platform\Audit;
use App\Modules\Support\Files;
use App\Modules\Support\Models\SupportTicket;
use App\Modules\Support\Notifier;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use stdClass;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** DineFlow staff: every restaurant's tickets in one place. Reads need support.view, changes need support.manage. */
class SupportCenterController extends Controller
{
    private const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

    public function index(Request $request): JsonResponse
    {
        $q = $this->base();
        foreach (['status', 'priority', 'category'] as $field) {
            if ($value = $request->query($field)) {
                $q->where("k.$field", $value);
            }
        }
        if (($who = $request->query('assigned')) !== null && $who !== '') {
            $who === 'none' ? $q->whereNull('k.assigned_to') : $q->where('k.assigned_to', $who === 'me' ? $request->user()->id : (int) $who);
        }
        if ($search = trim((string) $request->query('q', ''))) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $search).'%';
            $q->where(fn ($w) => $w->where('k.number', 'ilike', $like)->orWhere('k.subject', 'ilike', $like)->orWhere('t.name', 'ilike', $like)
                ->orWhereExists(fn ($u) => $u->from('users')->whereColumn('users.tenant_id', 't.id')->where('users.role', 'owner')->where(fn ($x) => $x->where('users.email', 'ilike', $like)->orWhere('users.name', 'ilike', $like))));
        }
        $q->orderByRaw("case k.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end")->orderByDesc('k.last_activity_at');

        return response()->json(['data' => $q->limit(300)->get()->map(fn (stdClass $k) => $this->row($k))->all(), 'assignees' => $this->assignees(),
            'counts' => DB::table('support_tickets')->selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status')->map(fn ($n) => (int) $n)->all()]);
    }

    /** Staff who can be given a ticket. */
    public function people(): JsonResponse
    {
        return response()->json(['data' => $this->assignees()]);
    }

    public function show(string $ticket): JsonResponse
    {
        return response()->json(['data' => $this->detail($this->find($ticket)), 'assignees' => $this->assignees()]);
    }

    /** A reply to the restaurant, or an internal note only DineFlow staff see. */
    public function reply(Request $request, string $ticket): JsonResponse
    {
        $k = $this->find($ticket);
        abort_if($k->status === 'closed', 422, 'This ticket is closed.');
        $data = $request->validate([
            'body' => ['required', 'string', 'min:1', 'max:5000'],
            'internal' => ['sometimes', 'boolean'],
            'status' => ['sometimes', Rule::in(['in_progress', 'waiting_restaurant', 'resolved'])],
        ] + Files::rules());
        $internal = (bool) ($data['internal'] ?? false);
        $user = $request->user();

        DB::transaction(function () use ($k, $data, $internal, $user, $request) {
            $id = DB::table('support_messages')->insertGetId([
                'ticket_id' => $k->id, 'tenant_id' => $k->tenant_id, 'author_side' => 'platform', 'author_name' => $user->name, 'body' => $data['body'], 'internal' => $internal, 'created_at' => now(),
            ]);
            Files::save($request, $id, (int) $k->tenant_id);
            $update = ['last_activity_at' => now(), 'updated_at' => now()];
            if (! $internal) {
                $update['status'] = $data['status'] ?? ($k->status === 'open' ? 'in_progress' : $k->status);
                if ($k->assigned_to === null) {
                    $update['assigned_to'] = $user->id;
                }
                Notifier::restaurant((int) $k->tenant_id, 'ticket_reply', "DineFlow replied to {$k->number}", '/help/support/'.$k->public_id);
            }
            DB::table('support_tickets')->where('id', $k->id)->update($update);
        });
        Audit::record($request, $internal ? 'ticket_note_added' : 'ticket_replied', Tenant::query()->find($k->tenant_id), ['number' => $k->number]);

        return response()->json(['data' => $this->detail($this->find($ticket))], 201);
    }

    /** Status, priority and assignment. Every change is written to the activity log. */
    public function update(Request $request, string $ticket): JsonResponse
    {
        $k = $this->find($ticket);
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(SupportTicket::STATUSES)],
            'priority' => ['sometimes', Rule::in(self::PRIORITIES)],
            'assigned_to' => ['sometimes', 'nullable', 'integer'],
        ]);
        $update = [];
        if (array_key_exists('assigned_to', $data) && $data['assigned_to'] !== null && ! collect($this->assignees())->contains('id', $data['assigned_to'])) {
            abort(422, 'That person cannot be assigned tickets.');
        }
        foreach (['status', 'priority', 'assigned_to'] as $field) {
            if (array_key_exists($field, $data) && $data[$field] !== $k->{$field}) {
                $update[$field] = $data[$field];
            }
        }
        if ($update) {
            DB::transaction(function () use ($k, &$update) {
                if (isset($update['status'])) {
                    $update['closed_at'] = $update['status'] === 'closed' ? now() : null;
                    Notifier::restaurant((int) $k->tenant_id, 'ticket_status', sprintf('%s is now %s', $k->number, str_replace('_', ' ', $update['status'])), '/help/support/'.$k->public_id);
                }
                DB::table('support_tickets')->where('id', $k->id)->update($update + ['last_activity_at' => now(), 'updated_at' => now()]);
            });
            Audit::record($request, 'ticket_updated', Tenant::query()->find($k->tenant_id), ['number' => $k->number] + $update);
        }

        return response()->json(['data' => $this->detail($this->find($ticket))]);
    }

    public function attachment(string $attachment): StreamedResponse
    {
        $file = DB::table('support_attachments')->where('id', $attachment)->first();
        abort_if($file === null, 404);

        return Files::download($file->path, $file->name);
    }

    private function base(): Builder
    {
        return DB::table('support_tickets as k')->join('tenants as t', 't.id', '=', 'k.tenant_id')->leftJoin('users as a', 'a.id', '=', 'k.assigned_to')
            ->select('k.*', 't.name as restaurant', 't.public_id as restaurant_id', 'a.name as assignee')
            ->selectRaw("(select email from users where tenant_id = t.id and role = 'owner' order by id limit 1) as owner_email")
            ->selectRaw("(select name from users where tenant_id = t.id and role = 'owner' order by id limit 1) as owner_name");
    }

    private function find(string $publicId): stdClass
    {
        $row = $this->base()->where('k.public_id', $publicId)->first();
        abort_if($row === null, 404);

        return $row;
    }

    /** @return list<array{id: int, name: string}> */
    private function assignees(): array
    {
        return User::query()->whereNull('tenant_id')->where('role', 'platform_admin')->whereNotNull('platform_role_id')->whereNull('platform_disabled_at')
            ->orderBy('name')->get(['id', 'name'])->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name])->all();
    }

    /** @return array<string, mixed> */
    private function row(stdClass $k): array
    {
        return ['id' => $k->public_id, 'number' => $k->number, 'category' => $k->category, 'subject' => $k->subject, 'status' => $k->status, 'priority' => $k->priority,
            'restaurant' => $k->restaurant, 'restaurant_id' => $k->restaurant_id, 'owner_name' => $k->owner_name, 'owner_email' => $k->owner_email,
            'assigned_to' => $k->assigned_to === null ? null : (int) $k->assigned_to, 'assignee' => $k->assignee, 'created_at' => $k->created_at, 'last_activity_at' => $k->last_activity_at];
    }

    /** @return array<string, mixed> */
    private function detail(stdClass $k): array
    {
        $files = DB::table('support_attachments')->whereIn('message_id', DB::table('support_messages')->where('ticket_id', $k->id)->select('id'))->get()->groupBy('message_id');
        $messages = DB::table('support_messages')->where('ticket_id', $k->id)->orderBy('id')->get()->map(fn (stdClass $m) => [
            'id' => (int) $m->id, 'side' => $m->author_side, 'author' => $m->author_name, 'body' => $m->body, 'internal' => (bool) $m->internal, 'at' => $m->created_at,
            'attachments' => ($files[$m->id] ?? collect())->map(fn (stdClass $a) => ['id' => (int) $a->id, 'name' => $a->name, 'size' => (int) $a->size, 'mime' => $a->mime])->values()->all(),
        ])->all();

        return $this->row($k) + ['messages' => $messages];
    }
}
