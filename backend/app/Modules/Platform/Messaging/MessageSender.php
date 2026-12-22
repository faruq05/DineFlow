<?php

namespace App\Modules\Platform\Messaging;

use App\Modules\Platform\CredentialSlots;
use App\Modules\Platform\PlatformSettings;
use App\Support\Mail\EmailProvider;
use App\Support\Sms\SmsFailed;
use App\Support\WhatsApp\WhatsAppFailed;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Sends one message from DineFlow to a restaurant or person, and records it. Each channel has a provider chosen in
 * Settings. "mock" writes to the log and sends nothing (never offered in production). Email can also use the server's
 * mailer or an SMTP account from the credential slots; SMS an HTTP gateway; WhatsApp Meta's Cloud API. A real provider
 * with empty slots refuses to send: nothing is ever shown as sent that was not.
 */
class MessageSender
{
    public const CHANNELS = ['sms', 'whatsapp', 'email'];

    public function __construct(private readonly EmailProvider $mail) {}

    /** @return array{provider: string, ready: bool, is_test: bool, note: string} */
    public function status(string $channel): array
    {
        $provider = PlatformSettings::get($channel.'_provider');
        [$ready, $note] = match ($provider) {
            'mock' => app()->isProduction() ? [false, 'Test messages are not allowed in production.'] : [true, 'Test mode: nothing is really sent.'],
            'server' => [true, 'Uses the mail server set up for this installation.'],
            'smtp' => $this->smtpMissing() === [] ? [true, 'Uses the SMTP account saved in Settings.'] : [false, 'Fill in the SMTP slots in Settings: '.implode(', ', $this->smtpMissing()).'.'],
            'gateway' => Providers::smsReady() ? [true, 'Uses the SMS gateway saved in Settings.'] : [false, 'Fill in the gateway address and API key in Settings.'],
            'cloud_api' => Providers::whatsappReady() ? [true, 'Uses the WhatsApp Business account saved in Settings.'] : [false, 'Fill in the access token and phone number ID in Settings.'],
            default => [false, 'This provider is not known.'],
        };

        return ['provider' => $provider, 'ready' => $ready, 'is_test' => $provider === 'mock', 'note' => $note];
    }

    /** Sends and records. Returns the new message id; `failed` rows are recorded when the provider rejects it. */
    public function send(string $channel, string $recipient, ?string $subject, string $body, ?int $tenantId, ?string $by, ?string $template = null, string $language = 'en'): int
    {
        $status = $this->status($channel);
        if (! $status['ready']) {
            throw ValidationException::withMessages(['channel' => [$status['note']]]);
        }

        $error = null;
        $providerId = null;
        try {
            if ($channel === 'whatsapp') {
                $whatsapp = Providers::whatsapp();
                $providerId = $template ? $whatsapp->sendTemplate($recipient, $template, $language) : $whatsapp->sendText($recipient, $body);
            } else {
                match ($status['provider']) {
                    'mock' => Log::info("[MOCK {$channel}] message not sent", ['length' => strlen($body)]),
                    'gateway' => Providers::smsGateway()->send($recipient, $body),
                    'server' => $this->mail->send($recipient, $subject ?? 'DineFlow', $body),
                    'smtp' => $this->sendSmtp($recipient, $subject ?? 'DineFlow', $body),
                    default => throw ValidationException::withMessages(['channel' => [$status['note']]]),
                };
            }
        } catch (ValidationException $e) {
            throw $e;
        } catch (SmsFailed|WhatsAppFailed $e) {
            $error = $e->getMessage();
        } catch (Throwable $e) {
            report($e);
            $error = 'The provider did not accept the message.';
        }

        return (int) DB::table('platform_messages')->insertGetId([
            'channel' => $channel, 'provider' => $status['provider'], 'is_test' => $status['is_test'], 'tenant_id' => $tenantId,
            'recipient' => $recipient, 'subject' => $channel === 'email' ? $subject : null, 'body' => $body,
            'status' => $error === null ? 'sent' : 'failed', 'error' => $error, 'provider_message_id' => $providerId, 'created_by' => $by, 'created_at' => now(),
        ]);
    }

    /** @return list<string> the SMTP slots still empty */
    private function smtpMissing(): array
    {
        $saved = DB::table('platform_credentials')->where('provider', 'smtp')->where('is_active', true)->pluck('name')->all();

        return array_values(array_diff(['host', 'port', 'from_address'], $saved));
    }

    private function sendSmtp(string $to, string $subject, string $body): void
    {
        $from = (string) CredentialSlots::value('smtp', 'from_address');
        $mailer = Mail::build([
            'transport' => 'smtp',
            'host' => CredentialSlots::value('smtp', 'host'),
            'port' => (int) CredentialSlots::value('smtp', 'port'),
            'username' => CredentialSlots::value('smtp', 'username'),
            'password' => CredentialSlots::value('smtp', 'password'),
            'timeout' => 10,
        ]);
        $mailer->raw($body, fn (Message $m) => $m->from($from)->to($to)->subject($subject));
    }
}
