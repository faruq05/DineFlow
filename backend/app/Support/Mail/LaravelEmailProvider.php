<?php

namespace App\Support\Mail;

use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Mail;

/** Sends through whatever Laravel mailer is configured (SMTP). */
class LaravelEmailProvider implements EmailProvider
{
    public function send(string $to, string $subject, string $text): void
    {
        Mail::raw($text, fn (Message $m) => $m->to($to)->subject($subject));
    }
}
