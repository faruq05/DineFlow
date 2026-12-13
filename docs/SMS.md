# DineFlow — SMS

SMS is used for one thing today: the code a guest enters before an order is sent.

## What is built
- `SmsProvider` (`backend/app/Support/Sms/`) is the only way to send. `MockSmsProvider` writes to the log and the screen shows the code. Production refuses to start with it.
- Limits: one code a minute and 10 a day per phone, 500 a day per restaurant (`SMS_DAILY_PER_PHONE`, `SMS_DAILY_PER_RESTAURANT`). Codes are stored hashed, last 5 minutes and allow 5 tries.

## Adding a real provider (on hold until you choose one)
1. Choose a Bangladesh SMS gateway and open an account. Ask for the API document, API key, an approved sender ID (masking) and the price per message.
2. Add a class that implements `SmsProvider`: `send()` calls the gateway and throws if it is refused; `isMock()` returns false. About 30 lines.
3. Add it to the `match` in `AppServiceProvider` under a driver name.
4. Set `SMS_DRIVER`, `SMS_API_KEY` and `SMS_SENDER_ID` in `docker/prod/.env`. Never commit them.
5. Send a test code to your own phone on a staging copy before a restaurant uses it.

Send long-running or retried sends through the queue if the gateway is slow. One code costs one message (about one SMS per order), so check the price against the pilot's order volume.
