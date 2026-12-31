# DineFlow — Database

PostgreSQL 17. The migrations in `backend/database/migrations` are the source of truth; this is the map.
Every tenant table has `tenant_id` (not null, foreign key, indexed). Money columns end in `_minor`; rates in `_bps` (1% = 100).

| Table | What it holds | Notes |
|---|---|---|
| `tenants` | One restaurant | `settings` JSON: branch details, theme, and `charges`: up to 6 `{name, rate_bps, on: food\|running}` lines the restaurant sets up; `allergens`: the restaurant's own list `{id, name, enabled}` |
| `users` | Staff and platform admins | `tenant_id` null = platform admin |
| `menu_categories`, `menu_items` | The menu | English and Bangla names; `tags`, `allergens` (ids) and `options` JSON: groups `{id, label, min, max, price_mode: add\|base, enabled, choices[{id, label, price_minor, enabled}]}` |
| `dining_tables` | Tables | only the SHA-256 of the QR token is stored |
| `table_sessions` | One visit at a table | at most one open per table |
| `table_guests` | One phone at one table: hashed guest token, verified phone | |
| `assistant_conversations` | Guest (3 h) or owner playground conversation: memory, summary, pending cart proposal, test cart | |
| `assistant_configs`, `assistant_config_versions` | Per-restaurant AI settings: draft and published versions | |
| `assistant_access_logs` | Who listed, viewed or deleted guest chats | |
| `assistant_messages` | Guest and assistant messages; `blocks` hold dish ids only, cards are rebuilt from the menu | |
| `assistant_usage` | One row per model call: provider, model, tokens, latency, status, tool results, corrections, playground and summary flags, time to first sentence, provider time, model calls, stalled calls, fallback used | |
| `table_cart_lines` | The shared cart before ordering; `guest_id` is the owner | |
| `orders`, `order_items` | Orders, with names, prices and `charges` lines copied at order time (older tax/service columns are no longer written) | order number unique per tenant |
| `order_status_logs` | Who changed an order's status | |
| `payments` | Cash, card and test online payments, refunds | |
| `otp_challenges` | Diner phone codes (hashed) | |
| `order_reviews` | One guest rating and comment per served order (`order_id` unique) |
| `coupons` | Single-use discount codes per restaurant |
| `guest_contacts` | Guest phone, consented email and last visit, for follow-up |
| `service_requests` | "Call server" and "Ask for bill" | |
| `expenses`, `stock_items` | Back office | API only, no screen yet |

## Offers and dish details (2026-12-15)

`menu_offers` (tenant_id, menu_item_id, label, percent_off, is_special, starts_at, ends_at). `menu_items` gained ingredients, spice_level, dietary, selling_point, is_recommended, popularity, allergens_checked. Popularity is computed from `order_items` when read (cached 10 minutes); nothing is stored.

## Platform admin (2026-12-17)

`tenants` gained `status` (`active` | `suspended`, indexed), `suspended_at`, `suspended_reason`. `platform_audit_logs` (user_id, actor_name, action, restaurant_id, restaurant_name, meta, ip, created_at) records every platform sign-in and change; it names `restaurant_id` rather than `tenant_id` because it belongs to the platform, not to one restaurant.

`website_inquiries`: contact messages and demo requests from the public website, before anyone is a restaurant, so it has no `tenant_id`. Only platform staff read it.
