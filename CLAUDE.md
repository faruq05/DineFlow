# DineFlow — Living Context

QR dine-in ordering SaaS. Laravel API + React (Vite/TS/Tailwind) monorepo. Multi-tenant, shared DB.
Full rules: `docs/RULES.md` · flows: `docs/FUNCTIONAL_FLOWS.md` · decisions: `docs/DECISIONS.md`.
Read this file at session start; open other docs only for the current task. Update sections 2–5 in place at session end.

## 1. Current plan (simplified MVP, ~8 wks)
- Scope: one branch per restaurant, roles `owner|waiter|kitchen`, polling (no Reverb), minimal admin.
- Deferred: AI, embeds, loyalty, CRM, WhatsApp, plans/metering, WP plugin, Postgres RLS, custom roles, multi-branch.
- **S1 (wk 1–2)** scaffold, Docker dev env, auth (Sanctum), restaurant signup, menu CRUD + images, tables + QR tokens.
- **S2 (wk 3–4)** public menu via QR, cart, pay-at-restaurant order, mock OTP, live order + kitchen (polling).
- **S3 (wk 5–6)** running bill, cash, close table, receipt, EN/BN, tax/service-charge settings.
- **S4 (wk 7–8)** pilot 3 restaurants, real SMS, backups, VPS. Then SSLCommerz → subscriptions → AI.
- Now: **S1 — auth + signup, Docker env verified.**

## 2. Done
- Repo `E:\projects\DineFlow`, branch `claude/stage1-scaffold` (pushed). Docs in `docs/`.
- `backend/`: Laravel 13 API-only, Sanctum, Pest 4, predis. `/` → JSON, `/up` → 200.
- `docker/`: `compose.yml` (app php-fpm, queue, nginx:8000, postgres 17, redis 7, mailpit), `php/Dockerfile` (php 8.3-fpm-alpine + intl, zip, pdo_pgsql, pcntl, bcmath), `nginx/default.conf`, `postgres/init/01-test-database.sql` (creates `dineflow_test`).
- **Verified:** containers healthy · migrations ran on PostgreSQL 17 · Redis PONG · Pest 6/6 on `dineflow_test` · dev DB `dineflow` untouched by tests.
- Tenancy core: `tenants` (ulid `public_id`), `users.tenant_id` (null = platform admin) + `role`; `App\Support\Tenancy\{TenantContext, BelongsToTenant}` (fails closed); `SetTenantFromUser` middleware (not yet used); `App\Support\Money\Money` (minor units).

## 3. Left (S1)
- [ ] Auth + restaurant signup (tenant + owner user); apply `SetTenantFromUser` on `/api/v1` dashboard routes; first cross-tenant endpoint leak test
- [ ] Prod guard: refuse mock drivers when `APP_ENV=production`
- [ ] Menu CRUD (categories, items, images on local disk)
- [ ] Tables + QR tokens (random, revocable)
- [x] `frontend/` pnpm workspace: `apps/customer`, `apps/dashboard`, `packages/{theme,ui,mocks}` — UI shell on mock data, themeable (see `frontend/README.md`). Still to do: `api-client`, `i18n` (EN/BN), wire to real API
- [ ] Seeder: The Urban Plate (BDT, Asia/Dhaka, 8 items, tables, 3 staff)
- [ ] Playwright/CI later (not yet)

## 4. Errors faced (open)
- Host port 5432 is used by native Windows PostgreSQL services (14 and 19). Docker Postgres is published on **5433**. Don't stop those services without asking.
- Host-side `backend/.env` uses `127.0.0.1:5433`; container env overrides use `postgres:5432` (in compose).

## 5. Errors solved
- No Composer → `~/bin/composer.phar` (sha256-verified) + wrapper. XAMPP PHP missing zip/pgsql/intl/sodium → `C:/Users/User/php-conf.d/dineflow.ini` (XAMPP php.ini untouched).
- Laravel 13 installer adds Boost `CLAUDE.md`/`AGENTS.md` → deleted; this file is canonical.
- `pest --init` hangs on a prompt → don't run it; already initialised.
- Compose `queue` had `image` without `build` → added build.
- **Tests hit the dev DB.** Container `env_file` values beat phpunit `<env>`, so `RefreshDatabase` (migrate:fresh) ran on `dineflow`. Dev DB held only migrations (no user data) and was rebuilt. Fix: `tests/TestCase.php` forces `pgsql.database = dineflow_test` and throws unless the name ends in `_test`.

## Dev env (Docker, Windows + Docker Desktop + WSL 2)
Run from repo root. Secrets: `docker/.env` (`DB_PASSWORD`) and `backend/.env` (gitignored). Copy from `docker/.env.example` and set the same `DB_PASSWORD` in both.
```
docker compose -f docker/compose.yml up -d
docker compose -f docker/compose.yml run --rm app composer install   # first run / after composer.json change
docker compose -f docker/compose.yml exec app php artisan migrate
docker compose -f docker/compose.yml exec app php vendor/bin/pest     # runs on PostgreSQL dineflow_test
```
URLs: API `http://localhost:8000` · Mailpit `http://localhost:8025` · Postgres host `127.0.0.1:5433`, Redis `6379`.
Vendor lives in named volume `backend_vendor` (not Windows vendor). Reset only with explicit owner approval (`down -v` deletes pgdata).

## 6. Do's / Don'ts
**Do**
- `tenant_id` NOT NULL + FK + index on every tenant table; use `BelongsToTenant`; add a cross-tenant leak test per endpoint.
- Resolve tenant server-side (auth user / slug / QR token). Ignore client-sent tenant, price, role.
- Money = integer minor units + ISO currency (`BDT`). Totals only on backend; snapshot names/prices into `order_items`.
- Keep order state and payment state separate. Order: New→Accepted→Preparing→Ready→Served→Completed|Cancelled. Payment: Unpaid|Pending|Paid|Partially Paid|Failed|Refunded.
- Idempotency-Key on order submit, payment init, webhooks.
- External services behind interfaces (`PaymentGateway`, `SmsProvider`, `EmailProvider`, `FileStorageProvider`); vendor SDKs only in adapters.
- Mocks labelled; refuse to boot with mock drivers when `APP_ENV=production`.
- QR = 32-byte random token, revocable; URL holds token only. Public IDs = ULID.
- Small commits; migration → backend → frontend → tests.
- Mark real-credential needs `NEEDS CREDENTIALS`.
- Tests must use PostgreSQL (`dineflow_test`). Never replace with SQLite silently.

**Don't**
- No takeaway, pickup, delivery, addresses, riders.
- No prices/totals from the frontend; no hardcoded tax, currency or settings.
- Never mark Paid from a redirect; only server-verified.
- No secrets in git or frontend bundles; no `env()` outside config.
- Don't delete volumes, databases or project files without owner approval.
- Don't run `pest --init` or `migrate:fresh` against `dineflow`.
- Don't use raw colors in components (use theme tokens like `bg-primary`) or format money by hand (`formatMoney`).
- Don't build deferred items (see §1) until MVP ships.
- Don't paste big files or whole docs; grep and show only failing test output.
