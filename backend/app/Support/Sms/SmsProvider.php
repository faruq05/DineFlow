<?php

namespace App\Support\Sms;

/** All SMS goes through this (rule 13). Real Bangladesh provider: NEEDS CREDENTIALS (Stage 4). */
interface SmsProvider
{
    public function send(string $phone, string $message): void;

    /** True only for the mock, which lets the UI show the code during development. */
    public function isMock(): bool;
}
