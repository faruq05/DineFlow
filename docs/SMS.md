# DineFlow — SMS

SMS is used for one thing today: the code a guest enters before an order is sent.

## What is built
- `SmsProvider` (`backend/app/Support/Sms/`) is the only way to send. `MockSmsProvider` writes to the log and the screen shows the code. Production refuses to start with it.
- Limits: one code a minute and 10 a day per phone, 500 a day per restaurant (`SMS_DAILY_PER_PHONE`, `SMS_DAILY_PER_RESTAURANT`). Codes are stored hashed, last 5 minutes and allow 5 tries.

## Connecting a real gateway (no code)
1. Open an account with a Bangladesh SMS seller. Ask for the API document, API key, an approved sender ID and the price per message.
2. Platform app, Settings: fill the SMS credential slots (API address, API key, sender ID), pick the request format (POST JSON, POST form or GET) and the four field names from their document, set SMS provider to "SMS gateway".
3. On the server set `SMS_DRIVER=gateway` (production refuses `mock`).
4. Send a test from the Messaging page to your own phone before a restaurant uses it.

Delivery records are on the Messaging page; the code itself is never stored there.

# WhatsApp (Meta Cloud API)
Fill the WhatsApp slots (phone number ID, business account ID, access token, app secret, verify token) and set the WhatsApp provider to "WhatsApp Business". In Meta's app settings, point the webhook at `https://<your domain>/api/v1/webhooks/whatsapp` with the same verify token and subscribe to `messages`. Free text only arrives within 24 hours of the person writing to you; otherwise send an approved template. `WHATSAPP_GRAPH_VERSION` sets the API version (default v25.0).
