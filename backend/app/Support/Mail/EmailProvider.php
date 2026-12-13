<?php

namespace App\Support\Mail;

/** All outgoing email goes through this. Mailpit receives it locally; production sets SMTP. */
interface EmailProvider
{
    public function send(string $to, string $subject, string $text): void;
}
