# DineFlow — API

Base path `/api/v1`, JSON. The full endpoint list with roles is [openapi.json](openapi.json); regenerate it with
`php artisan dineflow:openapi > ../docs/openapi.json` after changing routes.

## Who is calling
| Caller | How |
|---|---|
| Diner | The QR token in the path: `/t/{token}/…`. Order tracking and payment also send `X-Track-Token`, returned when the order is placed. |
| Staff | `Authorization: Bearer <token>` from `auth/login` or `auth/signup`. Writes are limited by role (`owner`, `waiter`, `kitchen`). |
| Platform admin | Same, with an account made by `php artisan dineflow:make-admin`. |

## Conventions
- Prices are integers in minor units. Clients send ids and quantities, never prices or totals.
- `Idempotency-Key` (8–100 letters, digits, `-`, `_`) is required to place an order, take or start a payment.
- Totals are `{subtotal, charges: [{name, rate_bps, amount}], total}`. The owner sets the charges with `PATCH /dashboard/settings`.
- Dish options: a `base` group is a size (exactly one pick, its price replaces the dish price); `add` groups add to it within `min`/`max`. Guests only receive what is switched on.
- Password: `POST /auth/password/forgot {email}` always answers 200; `POST /auth/password/reset {email, token, password}`.
- Public page: `GET /r/{slug}` (name, profile, theme, menu). No table, charges or staff data.
- Errors: `401` not signed in, `403` wrong role, `404` unknown or another restaurant's record, `409` conflicting state, `422` invalid input (with `errors`), `429` too many requests.

## Main diner flow
`GET /t/{token}` → `GET /t/{token}/menu` → `POST /t/{token}/otp` → `POST /t/{token}/otp/verify` → `POST /t/{token}/orders` → `GET /t/{token}/orders/{order}`
