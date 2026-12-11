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
- 2026-12-11: repo cloned; docs in `docs/`; this file.
- `backend/` Laravel 13 API-only (Vite/views removed), Sanctum (`install:api`), Pest 4, predis. Root `/` returns JSON.
- `docker/compose.yml` (app php-fpm, queue, nginx:8000, postgres:5432, redis, mailpit:8025) + `docker/php/Dockerfile`; `backend/.env.example` = Docker defaults + `SMS_DRIVER/PAYMENT_DRIVER=mock`.
- Tenancy core: `tenants` table (ulid `public_id`, slug, currency, timezone, locale, settings); `users.tenant_id` (null = platform admin) + `users.role`; `App\Support\Tenancy\{TenantContext (scoped), BelongsToTenant}` (fails closed, context overrides client tenant_id); `SetTenantFromUser` middleware (not yet aliased/used); `App\Support\Money\Money` (minor units, basis-point percent, half-up).
- Tests: 6 passing (`MoneyTest`, `TenantIsolationTest`).

## 3. Left (S1)
- [ ] Auth + restaurant signup (creates tenant + owner user); alias `SetTenantFromUser` on `/api/v1` dashboard routes
- [ ] Prod guard: refuse mock drivers when `APP_ENV=production`
- [ ] Menu CRUD (categories, items, images on local disk)
- [ ] Tables + QR tokens (random, revocable)
- [ ] `frontend/` pnpm workspace: `apps/customer`, `apps/dashboard`, `packages/ui`
- [ ] Seeder: The Urban Plate (BDT, Asia/Dhaka, 8 items, tables, 3 staff)

## 4. Errors faced (open)
- No Docker on machine → compose stack untested; Postgres/Redis/Mailpit can't run. Owner: install Docker Desktop. Meanwhile local `.env` uses SQLite; tests use in-memory SQLite.

## 5. Errors solved
- No Composer → `~/bin/composer.phar` (sha256-verified) + `~/bin/composer` wrapper.
- XAMPP PHP missing zip/pgsql/intl/sodium → extra ini at `C:/Users/User/php-conf.d/dineflow.ini`; XAMPP php.ini untouched.
- `pest --init` hangs (interactive prompt) → don't run it; already initialised.
- Laravel 13 installer adds Boost `CLAUDE.md`/`AGENTS.md` in backend → deleted; root CLAUDE.md is canonical.

## Dev env (Git Bash, every shell)
`export PHP_INI_SCAN_DIR="C:/Users/User/php-conf.d" PATH="/c/xampp/php:$HOME/bin:$PATH"` · tests: `cd backend && php vendor/bin/pest`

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
