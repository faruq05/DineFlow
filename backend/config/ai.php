<?php

return [
    // Master switch. When false the assistant endpoint answers "unavailable" and nothing calls Node.
    'enabled' => (bool) env('AI_ENABLED', true),

    // The Node.js AI service (see ai-service/). Internal Docker network only.
    'url' => env('AI_INTERNAL_URL', 'http://ai:3000'),

    // Shared HMAC secret for requests between Laravel and the AI service. 32+ characters.
    'secret' => env('AI_INTERNAL_SECRET'),

    'turn_timeout_seconds' => (int) env('AI_TURN_TIMEOUT', 30),

    // Circuit breaker: after this many failures in a row, stop calling the AI service for a while.
    'breaker' => [
        'failures' => (int) env('AI_BREAKER_FAILURES', 3),
        'open_seconds' => (int) env('AI_BREAKER_OPEN_SECONDS', 60),
    ],

    // Caps. A capped restaurant gets a clear message; nothing falls back to a paid provider.
    'caps' => [
        'turns_per_restaurant_per_day' => (int) env('AI_DAILY_TURNS_PER_RESTAURANT', 500),
        'turns_per_guest_per_day' => (int) env('AI_DAILY_TURNS_PER_GUEST', 60),
        'playground_turns_per_day' => (int) env('AI_DAILY_PLAYGROUND_TURNS', 100),
    ],

    // A conversation goes quiet after this many hours.
    'conversation_hours' => 3,

    // A dish may be called quick only when its recorded preparation time is at most this.
    'quick_minutes' => (int) env('AI_QUICK_MINUTES', 15),

    // Guest chats are deleted this many days after their last message (dineflow:assistant-purge).
    'retention_days' => 30,
];
