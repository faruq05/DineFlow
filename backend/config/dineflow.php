<?php

return [
    // Base URL of the customer web app. QR codes point to {customer_url}/t/{token}.
    'customer_url' => env('CUSTOMER_APP_URL', 'http://localhost:5173'),

    // Provider drivers. Checked at boot: 'mock' is refused when APP_ENV=production.
    'drivers' => [
        'sms' => env('SMS_DRIVER', 'mock'),
        'payment' => env('PAYMENT_DRIVER', 'mock'),
    ],
];
