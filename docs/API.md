# DineFlow — API

Base path `/api/v1`, JSON. The full endpoint list with roles is [openapi.json](openapi.json); regenerate it with
`php artisan dineflow:openapi > ../docs/openapi.json` after changing routes.

## Who is calling
| Caller | How |
|---|---|
| Diner | The QR token in the path: `/t/{token}/…`. The cart, `otp/verify` and placing an order also send `X-Guest-Token`. Order tracking and payment send `X-Track-Token`, returned when the order is placed. |
| Staff | `Authorization: Bearer <token>` from `auth/login` or `auth/signup`. Writes are limited by role (`owner`, `waiter`, `kitchen`). |
| Platform admin | Same, with an account made by `php artisan dineflow:make-admin`. |

## Conventions
- Prices are integers in minor units. Clients send ids and quantities, never prices or totals.
- `Idempotency-Key` (8–100 letters, digits, `-`, `_`) is required to place an order, take or start a payment.
- Totals are `{subtotal, charges: [{name, rate_bps, amount}], total}`. The owner sets the charges with `PATCH /dashboard/settings`.
- Dish options: a `base` group is a size (exactly one pick, its price replaces the dish price); `add` groups add to it within `min`/`max`. Guests only receive what is switched on.
- Password: `POST /auth/password/forgot {email}` always answers 200; `POST /auth/password/reset {email, token, password}`.
- There is no public menu page: the menu is only reached through a table's QR link.
- Table bill: `GET /t/{token}/orders/{order}/bill` (with `X-Track-Token`) lists the sitting's orders, totals, `due` and `can_pay`. `POST …/payments` pays everything due, only once every order is served. The counter `settle` call has the same rule (409 while an order is unserved).
- Guest token: `POST /t/{token}/guests` returns a random `guest_token` (stored only as a hash, valid at that table only). Send it as `X-Guest-Token` on cart calls, `otp/verify` and `POST /t/{token}/orders`; a missing or foreign token gets `401`, and the app then asks for a new one. Each cart line belongs to the guest who added it: `PATCH /t/{token}/cart/{line}` by another guest is `403`. A correct OTP records the phone on the guest. An order needs `cart_line_ids` (the guest's own lines, else `409`) and a phone that guest has verified (else `403`); the order is built from those lines, and any `lines` sent in the body are ignored.
- AI waiter, guest: `GET /t/{token}/assistant` → `{enabled, name, greeting}`. With `X-Guest-Token`: `GET /t/{token}/assistant/messages` (last 30), `POST /t/{token}/assistant/messages {message, locale?}` (20 per minute) → `{message: {id, role, text, cards, action, created_at}, cart_changed}`, and `POST /t/{token}/assistant/actions/{id} {decision: confirm|cancel}` → `{status: done|cancelled|expired|failed, message, cart_changed}`. `action` is `{id, summary}` while a cart change waits for the guest. When the assistant cannot answer: `503 {kind: quota|timeout|unavailable|breaker_open|error}`; at the daily cap `429 {kind: capped}`. The guest app sends `X-Chat-Session` (a random id kept per browser tab): each tab has its own chat, and a chat ends once the table's bill is paid. A failed turn keeps the guest's message and adds no reply, unless the cart was already changed or the server has a question to ask.
  - With `Accept: text/event-stream` the same POST streams: `delta {text}` (checked sentences), then one `done {message, cart_changed}` or `error {kind, message}`; lines starting `:` are heartbeats. A stream without `done` or `error` is incomplete and nothing is saved. A dish the guest clearly orders is added at once; removals, reductions and unclear messages return `action` to confirm.
- AI waiter, owner only (`/dashboard/assistant/…`): `usage`; `config` (GET), `config/draft` (PUT, DELETE), `config/publish`, `config/versions`, `config/versions/{version}/restore`; `playground/conversations` (POST), `…/{id}`, `…/{id}/messages {message, config: draft|published}`, `…/{id}/actions/{action}`; `conversations` (list), `conversations/{id}` (GET anonymised, DELETE).
- AI internal routes (not public, not in OpenAPI): `POST /internal/ai/tools/{name}` is served only on the Docker-network port 8081 of nginx and needs an HMAC signature (`X-Dineflow-Timestamp`, `-Request-Id`, `-Signature`; 60 s window, one use per request id) plus a signed envelope from Laravel. Tools: `search_menu`, `get_dish_details`, `get_restaurant_allergens`, `show_items`, `add_to_cart` (needs `guest_confirmed: true`; adds to the envelope guest's own cart through the same rules as `POST /cart`). Errors are typed: `not_found`, `not_allowed`, `invalid`.
- Receipt: `POST /t/{token}/orders/{order}/receipt` (`X-Track-Token`; `email` required). Sends the settled table's receipt as plain text through `EmailProvider`; only once the table has paid (409 before that, 503 if the send fails). The address is not stored.
- Review: `POST /t/{token}/orders/{order}/review` (`X-Track-Token`; `rating` 1-5, `comment` optional). One per order, only once served; the daily report lists them, and `GET /dashboard/reviews` (owner) returns each with guest name, phone, order and dishes.
- Coupons: owner `GET /dashboard/marketing`, `POST /dashboard/coupons` (`kind` percent in basis points or amount in minor units, `expires_on`), `DELETE /dashboard/coupons/{code}`. Guests send `coupon` with `quote` and order; single use, discount comes off the food before charges.
- Follow-up: `PATCH /dashboard/follow-up` (`enabled`, `after_days`, `percent`, `valid_days`; off until switched on), `POST /dashboard/follow-up/send`; `dineflow:follow-ups` runs daily in the `scheduler` service. Orders take `email` and `consent`; `/unsubscribe/{token}` withdraws it.
- Kitchen, per dish: each order item has `id`, `status` (`Pending` | `Preparing` | `Ready` | `Served`) and `progress` `{qty, preparing, ready, served}`. The counts are cumulative: `ready` includes `served`. A dish moves one stage at a time, so `served <= ready <= preparing <= qty`. Staff (any role) move a dish with `PATCH /dashboard/orders/{order}/items/{item}` body `{to: "preparing"|"ready"|"served", qty?}`; without `qty` every unit still waiting at that stage moves. Returns the order (`409` when units are not there yet, or the order is not accepted, cancelled or finished; `404` for another restaurant's order or dish).
- Order status follows its dishes: `Preparing` once any dish is cooking, `Ready` once every dish is ready, `Served` once every dish is served (only forward). Moving the whole order (`PATCH /dashboard/orders/{order}/status`) moves every dish with it. The bill is unchanged: totals still come from the order.
- Order history: `GET /dashboard/orders/history?date=YYYY-MM-DD` (owner, waiter) lists that day's orders, finished and cancelled included.
- VAT base: `settings.charges` lines apply in order. `on: food` is a share of the food price; `on: running` covers the food and every line above it, so a charge placed below VAT carries no VAT.
- Errors: `401` not signed in, `403` wrong role, `404` unknown or another restaurant's record, `409` conflicting state, `422` invalid input (with `errors`), `429` too many requests.

## Main diner flow
`GET /t/{token}` → `GET /t/{token}/menu` → `POST /t/{token}/guests` → cart calls → `POST /t/{token}/otp` → `POST /t/{token}/otp/verify` → `POST /t/{token}/orders` → `GET /t/{token}/orders/{order}`

## Offers and dish details

Owner only. `GET /dashboard/offers` → `{data: {offers, dishes}}`; `POST /dashboard/offers` `{menu_item_id, percent_off (0–90), is_special, label?, starts_at, ends_at}` with times as `YYYY-MM-DDTHH:mm` in the restaurant's timezone; `DELETE /dashboard/offers/{id}`. A running offer lowers the dish price (and each size, never add-ons) in the menu, cart, quote and order.

Dishes also take `ingredients[]`, `spice_level` (none|mild|medium|hot), `dietary[]`, `selling_point`, `is_recommended`, `popularity` (yes|no|null = from sales), `allergens_checked`. The guest menu adds `was`, `offer`, `special`, `popular`, `recommended` and those fields. AI settings add `announcements`, `policies`, `popular_top` (3) and `popular_min_orders` (30, orders in the last 30 days).

## Platform admin (2026-12-17)

Separate from restaurant staff. `POST /platform/auth/login` (`throttle 5/min`) accepts only platform accounts (no restaurant) and issues a 12-hour token with the `platform` ability; restaurant staff tokens never reach `/platform/*`, and platform accounts cannot sign in to a restaurant. Everything below needs `auth:sanctum` + `platform` token + role `platform_admin`.

- `GET /platform/me`, `POST /platform/auth/logout`.
- `GET /platform/overview?days=7|30|90`: restaurant counts, orders, sales per currency (never added across currencies), reviews, AI use, daily series, ranking, attention flags, the flag `rules`, and `unavailable` (subscriptions, SMS, WhatsApp, system health: not measured, so no numbers).
- `GET /platform/restaurants?days=` list with per-period figures and flags; `GET /platform/restaurants/{id}` detail (owners, team by role, orders by status, busy hours, best sellers, money collected, AI, recent platform actions).
- `POST /platform/restaurants` (name, owner_name, owner_email, currency, timezone, locale): creates the restaurant and owner; the owner gets an emailed link to choose a password, none is shown. `PATCH /platform/restaurants/{id}` (name, timezone, locale; currency is fixed). `POST …/suspend` (`reason`) signs staff out and blocks staff and guests; `POST …/activate`; `POST …/invitation` re-sends the password link.
- `GET /platform/activity`: the latest 200 platform actions.
- Sales = total of non-cancelled orders, same as the restaurant's daily report. Days follow `PLATFORM_TIMEZONE` (default Asia/Dhaka).

## Public website (2026-12-31)
- `GET /site`: active plans, plan catalogue labels, public contact details and the two sign-in addresses. No sign-in, no restaurant data.
- `POST /site/inquiries` (`Idempotency-Key`, 6 a minute): `kind` `contact` or `demo`; answers with a reference such as `W-00001`. `fax_number` must stay empty (it catches bots).
- Platform staff: `GET /platform/support/inquiries`, `GET|PATCH /platform/support/inquiries/{id}` (`support.view`, `support.manage`).

## Guest online payment switch

`PUT /api/v1/platform/restaurants/{restaurant}/online-payments` with `{"enabled": true|false}` (permission `restaurants.manage`). Off by default for every restaurant. While off, guest payment start and confirm answer 404 and `online_payments` is false. Payments already opened with SSLCommerz are still recorded from its notices, and refunds still work.

## Guest phone code (OTP) switch

`PUT /api/v1/platform/restaurants/{restaurant}/otp` with `{"enabled": true|false}` (permission `restaurants.manage`). Off by default. While off, `otp_required` is false, the code endpoints answer 404, `verification_token` is not needed to order, and each table is limited to 15 orders in 10 minutes.
