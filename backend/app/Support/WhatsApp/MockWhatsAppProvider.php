<?php

namespace App\Support\WhatsApp;

use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/** MOCK: writes to the log, sends nothing. */
class MockWhatsAppProvider implements WhatsAppProvider
{
    public function sendText(string $to, string $body): string
    {
        Log::info('[MOCK whatsapp] message not sent', ['length' => strlen($body)]);

        return 'mock-'.Str::ulid();
    }

    public function sendTemplate(string $to, string $name, string $language): string
    {
        Log::info('[MOCK whatsapp] template not sent', ['template' => $name, 'language' => $language]);

        return 'mock-'.Str::ulid();
    }

    public function templates(): array
    {
        return [];
    }
}
