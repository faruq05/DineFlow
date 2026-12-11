# DineFlow — Living Context

QR dine-in ordering SaaS. Laravel API + React (Vite/TS/Tailwind) monorepo. Multi-tenant, shared DB.
Full rules: `docs/RULES.md` · flows: `docs/FUNCTIONAL_FLOWS.md` · decisions: `docs/DECISIONS.md`.
Read this file only at session start; open other docs only for the task at hand. Update sections 2–5 in place at session end.

## 1. Current plan (simplified MVP, ~8 wks)
- Scope: one branch per restaurant, fixed roles `owner|waiter|kitchen`, polling (no Reverb), minimal admin.
- Deferred: AI, embeds/iframe, loyalty, CRM, WhatsApp, plans/metering, WP plugin, Postgres RLS, custom roles, multi-branch.
- **S1 (wk 1–2)** scaffold (backend/ + frontend/ + docker/), Docker Compose (Postgres, Redis, Mailpit), `.env.example`, auth (Sanctum), restaurant signup, menu CRUD + images, tables + QR tokens.
- **S2 (wk 3–4)** public menu via QR, cart, order (pay-at-restaurant), mock OTP, live order + kitchen screens (polling).
- **S3 (wk 5–6)** running bill, cash payment, close table, receipt, EN/BN, tax/service-charge settings.
- **S4 (wk 7–8)** pilot 3 restaurants, real SMS, backups, VPS.
- After: SSLCommerz → subscriptions → AI.
- Now: **S1 — scaffold**.

## 2. Done
- 2026-12-11: repo cloned to `E:\projects\DineFlow`; docs copied to `docs/`; this file created.

## 3. Left (S1)
- [ ] Install toolchain (see Errors faced)
- [ ] `backend/` Laravel 12 + Sanctum + Pest; module folders `app/Modules/*`, `app/Support/*`
- [ ] `docker/` compose: app, nginx, postgres, redis, mailpit; `.env.example`
- [ ] `TenantContext` + `BelongsToTenant` trait + leak test; `Money` value object
- [ ] Auth + restaurant signup (creates tenant + owner user)
- [ ] Menu CRUD (categories, items, images on local disk)
- [ ] Tables + QR tokens (random, revocable)
- [ ] `frontend/` pnpm workspace: `apps/customer`, `apps/dashboard`, `packages/ui`
- [ ] Seeder: The Urban Plate (BDT, Asia/Dhaka, 8 items, tables, 3 staff)

## 4. Errors faced (open)
- No Docker on machine → Postgres/Redis/Mailpit can't run. Owner must install Docker Desktop. Meanwhile: SQLite for local dev/tests.
- XAMPP PHP 8.3 lacks `pdo_pgsql`; no Composer installed.

## 5. Errors solved
- (none yet)

## 6. Do's / Don'ts
**Do**
- `tenant_id` NOT NULL + FK + index on every tenant table; use `BelongsToTenant`; add a cross-tenant leak test per endpoint.
- Resolve tenant server-side (auth user / slug / QR token). Ignore client-sent tenant, price, role.
- Money = integer minor units + ISO currency (`BDT`). Totals computed only on backend; snapshot names/prices into `order_items`.
- Keep order state and payment state separate. Order: New→Accepted→Preparing→Ready→Served→Completed|Cancelled. Payment: Unpaid|Pending|Paid|Partially Paid|Failed|Refunded.
- Idempotency-Key on order submit, payment init, webhooks.
- External services behind interfaces (`PaymentGateway`, `SmsProvider`, `EmailProvider`, `FileStorageProvider`, …); vendor SDKs only in adapters.
- Mocks labelled; app refuses to boot with mock drivers when `APP_ENV=production`.
- QR = 32-byte random token, revocable; URL holds token only. Public IDs = ULID.
- Small commits; migration → backend → frontend → tests. Tax/currency/settings as data.
- Mark real-credential needs `NEEDS CREDENTIALS`.

**Don't**
- No takeaway, pickup, delivery, addresses, riders.
- No prices/totals from the frontend; no hardcoded tax rates, currency or settings.
- Never mark Paid from a redirect; only server-verified.
- No secrets in git or frontend bundles; no `env()` outside config.
- Don't build deferred items (see §1) until MVP ships.
- Don't read whole docs or paste big files; grep, targeted edits, show only failing test output.
