<?php

return [
    // Base URL of the customer web app. QR codes point to {customer_url}/t/{token}.
    'customer_url' => env('CUSTOMER_APP_URL', 'http://localhost:5173'),

    // Base URL of the staff dashboard. Password reset links point to {dashboard_url}/reset-password.
    'dashboard_url' => env('DASHBOARD_URL', 'http://localhost:5174'),

    // Caps on one-time codes, so nobody can run up an SMS bill or flood a phone.
    'sms_limits' => [
        'per_phone_per_day' => (int) env('SMS_DAILY_PER_PHONE', 10),
        'per_restaurant_per_day' => (int) env('SMS_DAILY_PER_RESTAURANT', 500),
    ],

    // Provider drivers. Checked at boot: 'mock' is refused when APP_ENV=production.
    'drivers' => [
        'sms' => env('SMS_DRIVER', 'mock'),
        'payment' => env('PAYMENT_DRIVER', 'mock'),
    ],
];
