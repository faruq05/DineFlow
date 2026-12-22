<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\Audit;
use App\Modules\Platform\Messaging\MessageSender;
use App\Modules\Platform\Messaging\Providers;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\WhatsApp\WhatsAppFailed;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use stdClass;

/** SMS, WhatsApp and email from DineFlow: what each channel is connected to, the send form and the history. */
class MessagingController extends Controller
{
    public function __construct(private readonly MessageSender $sender) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate(['channel' => ['sometimes', 'in:'.implode(',', MessageSender::CHANNELS)]]);
        $channel = (string) $request->query('channel', 'sms');

        $messages = DB::table('platform_messages as m')->leftJoin('tenants as t', 't.id', '=', 'm.tenant_id')->where('m.channel', $channel)
            ->orderByDesc('m.id')->limit(100)->get(['m.*', 't.name as restaurant'])
            ->map(fn (stdClass $m) => [
                'id' => (int) $m->id, 'recipient' => $this->mask((string) $m->recipient), 'restaurant' => $m->restaurant, 'subject' => $m->subject,
                'body' => $m->body, 'status' => $m->status, 'error' => $m->error, 'is_test' => (bool) $m->is_test, 'provider' => $m->provider,
                'by' => $m->created_by, 'at' => substr((string) $m->created_at, 0, 16),
            ])->all();

        $channels = [];
        foreach (MessageSender::CHANNELS as $name) {
            $channels[$name] = $this->sender->status($name);
        }

        return response()->json(['data' => [
            'channel' => $channel, 'channels' => $channels, 'messages' => $messages,
            'restaurants' => Tenant::query()->orderBy('name')->get(['public_id', 'name'])->map(fn (Tenant $t) => ['id' => $t->public_id, 'name' => $t->name])->all(),
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'channel' => ['required', 'in:'.implode(',', MessageSender::CHANNELS)],
            'recipient' => ['required', 'string', 'max:190', $request->input('channel') === 'email' ? 'email' : 'regex:/^\+?[0-9]{8,15}$/'],
            'subject' => ['nullable', 'string', 'max:160', 'required_if:channel,email'],
            'body' => ['required_without:template', 'nullable', 'string', 'max:2000'],
            'template' => ['nullable', 'string', 'max:512', 'regex:/^[a-z0-9_]+$/'],
            'language' => ['nullable', 'string', 'regex:/^[a-z]{2}(_[A-Z]{2})?$/'],
            'restaurant_id' => ['nullable', 'string', 'size:26'],
        ]);
        $tenant = empty($data['restaurant_id']) ? null : Tenant::query()->where('public_id', $data['restaurant_id'])->firstOrFail();

        $template = $data['channel'] === 'whatsapp' ? ($data['template'] ?? null) : null;
        $body = $template ? "Template: {$template}" : (string) ($data['body'] ?? '');
        if ($body === '') {
            throw ValidationException::withMessages(['body' => ['Write a message.']]);
        }

        $id = $this->sender->send($data['channel'], $data['recipient'], $data['subject'] ?? null, $body, $tenant?->id, $request->user()?->email, $template, $data['language'] ?? 'en');
        $status = DB::table('platform_messages')->where('id', $id)->value('status');
        Audit::record($request, 'message_sent', $tenant, ['channel' => $data['channel'], 'status' => $status]);

        return response()->json(['data' => ['id' => $id, 'status' => $status]], 201);
    }

    /** The templates Meta holds for the saved business account; empty while WhatsApp is not set up. */
    public function templates(): JsonResponse
    {
        try {
            return response()->json(['data' => Providers::whatsapp()->templates()]);
        } catch (WhatsAppFailed $e) {
            throw ValidationException::withMessages(['channel' => [$e->getMessage()]]);
        }
    }

    private function mask(string $recipient): string
    {
        if (str_contains($recipient, '@')) {
            [$name, $domain] = explode('@', $recipient, 2);

            return substr($name, 0, 2).'***@'.$domain;
        }

        return '***'.substr($recipient, -4);
    }
}
