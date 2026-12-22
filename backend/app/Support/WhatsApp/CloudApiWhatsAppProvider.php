<?php

namespace App\Support\WhatsApp;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

/** Meta's WhatsApp Cloud API. Built only when a token and phone number ID are saved. */
class CloudApiWhatsAppProvider implements WhatsAppProvider
{
    public function __construct(
        private readonly string $token,
        private readonly string $phoneNumberId,
        private readonly ?string $businessAccountId,
        private readonly string $version,
    ) {}

    public function sendText(string $to, string $body): string
    {
        return $this->message($to, ['type' => 'text', 'text' => ['body' => $body]]);
    }

    public function sendTemplate(string $to, string $name, string $language): string
    {
        return $this->message($to, ['type' => 'template', 'template' => ['name' => $name, 'language' => ['code' => $language]]]);
    }

    public function templates(): array
    {
        if (! $this->businessAccountId) {
            return [];
        }
        try {
            $res = $this->http()->get($this->url($this->businessAccountId.'/message_templates'), ['fields' => 'name,language,status', 'limit' => 100]);
        } catch (ConnectionException) {
            throw new WhatsAppFailed('WhatsApp could not be reached.');
        }
        if (! $res->successful()) {
            throw new WhatsAppFailed('WhatsApp did not return the templates. Check the token and business account ID.');
        }

        return array_values(array_map(fn (array $t) => ['name' => (string) ($t['name'] ?? ''), 'language' => (string) ($t['language'] ?? ''), 'status' => (string) ($t['status'] ?? '')], (array) $res->json('data', [])));
    }

    /** @param  array<string, mixed>  $content */
    private function message(string $to, array $content): string
    {
        try {
            $res = $this->http()->post($this->url($this->phoneNumberId.'/messages'), ['messaging_product' => 'whatsapp', 'to' => ltrim($to, '+')] + $content);
        } catch (ConnectionException) {
            throw new WhatsAppFailed('WhatsApp could not be reached.');
        }
        $id = $res->json('messages.0.id');
        if (! $res->successful() || ! is_string($id)) {
            throw new WhatsAppFailed('WhatsApp did not accept the message.');
        }

        return $id;
    }

    private function http(): PendingRequest
    {
        return Http::withToken($this->token)->timeout(10)->connectTimeout(5)->withoutRedirecting();
    }

    private function url(string $path): string
    {
        return "https://graph.facebook.com/{$this->version}/{$path}";
    }
}
