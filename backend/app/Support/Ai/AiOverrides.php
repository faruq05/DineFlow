<?php

namespace App\Support\Ai;

/** Choices and keys that replace the AI service's own environment settings for one call. */
interface AiOverrides
{
    /** @return array<string, string> only what was actually set; empty means "use the service's own settings" */
    public function current(): array;
}
