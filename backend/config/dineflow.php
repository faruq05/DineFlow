<?php

return [
    // Public guest address while a tunnel runs (scripts/DineFlow-Public.ps1 sets it, then clears it).
    'public_guest_url' => env('PUBLIC_GUEST_URL'),

    // Base URL of the customer web app. QR codes point to {customer_url}/t/{token}.
    'customer_url' => env('CUSTOMER_APP_URL', 'http://localhost:5173'),

    // This computer's network address for phone testing on the same Wi-Fi (set by DineFlow-Start.bat). Used only while
    // CUSTOMER_APP_URL still says localhost. Leave empty in production.
    'lan_host' => env('LAN_HOST'),

    // Base URL of the staff dashboard. Password reset links point to {dashboard_url}/reset-password.
    'dashboard_url' => env('DASHBOARD_URL', 'http://localhost:5174'),

    // Time zone for the platform admin's "today" and daily charts (each restaurant keeps its own for its own pages).
    'platform_timezone' => env('PLATFORM_TIMEZONE', 'Asia/Dhaka'),

    // DineFlow's own billing: the currency of plans, invoices and platform books, and days until an invoice is due.
    'platform_currency' => env('PLATFORM_CURRENCY', 'BDT'),
    'invoice_due_days' => (int) env('INVOICE_DUE_DAYS', 7),

    // Base URL of the platform admin app, shown by dineflow:make-admin.
    'platform_url' => env('PLATFORM_APP_URL', 'http://localhost:5175'),

    // Meta's Graph API version used for WhatsApp. Meta retires old versions, so keep it current.
    'whatsapp_graph_version' => env('WHATSAPP_GRAPH_VERSION', 'v25.0'),

    // Caps on one-time codes, so nobody can run up an SMS bill or flood a phone.
    'sms_limits' => [
        'per_phone_per_day' => (int) env('SMS_DAILY_PER_PHONE', 10),
        'per_restaurant_per_day' => (int) env('SMS_DAILY_PER_RESTAURANT', 500),
    ],

    // Key that encrypts provider credentials stored in the database. Set it in .env ("base64:" plus 32 random bytes); never commit it.
    'credentials_key' => env('PLATFORM_CREDENTIALS_KEY', ''),

    // Provider drivers. Checked at boot: 'mock' is refused when APP_ENV=production.
    'drivers' => [
        'sms' => env('SMS_DRIVER', 'mock'),
        'payment' => env('PAYMENT_DRIVER', 'mock'),
    ],
];
