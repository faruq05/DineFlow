<?php

namespace App\Support\WhatsApp;

/** All outgoing WhatsApp goes through this. Both calls return the provider's message id and throw WhatsAppFailed. */
interface WhatsAppProvider
{
    /** Free text: WhatsApp only delivers it within 24 hours of the person's last message. */
    public function sendText(string $to, string $body): string;

    /** An approved template, which may start a conversation. */
    public function sendTemplate(string $to, string $name, string $language): string;

    /** @return list<array{name: string, language: string, status: string}> */
    public function templates(): array;
}
