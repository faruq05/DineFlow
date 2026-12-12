# DineFlow — Living Context

QR dine-in ordering SaaS. Laravel API + React (Vite/TS/Tailwind) monorepo. Multi-tenant, shared DB.
Full rules: `docs/RULES.md` · flows: `docs/FUNCTIONAL_FLOWS.md` · decisions: `docs/DECISIONS.md`.
Read this file at session start; open other docs only for the current task. Update sections 2–5 in place at session end.

## 1. Current plan (simplified MVP, ~8 wks)
- Scope: one branch per restaurant, roles `owner|waiter|kitchen`, polling (no Reverb), minimal admin.
- Deferred: AI, embeds, loyalty, CRM, WhatsApp, plans/metering, WP plugin, Postgres RLS, custom roles, multi-branch.
- **S1 (wk 1–2)** scaffold ✅, Docker ✅, auth + signup ✅, menu + images ✅, tables + QR ✅, seed ✅, mock guard ✅, frontend shell ✅ (Omor, PR #2). Left: wire frontend to the API.
- **S2 (wk 3–4)** public menu via QR, cart, pay-at-restaurant order, mock OTP, live order + kitchen (polling).
- **S3 (wk 5–6)** running bill, cash, close table, receipt, EN/BN, tax/service-charge settings.
- **S4 (wk 7–8)** pilot 3 restaurants, real SMS, backups, VPS. Then SSLCommerz → subscriptions → AI.

## 2. Done
- Repo `E:\projects\DineFlow`, branch `claude/stage1-scaffold` (pushed). Docs in `docs/`.
- Docker dev env verified: Postgres 17 (host **5433**), Redis, Mailpit (8025), Nginx (8000 → `/up`), app + queue. Migrations on Postgres.
- Tenancy: `tenants` (ulid `public_id`), `users.tenant_id` (null = platform admin) + `role` (not mass-assignable; set explicitly). `App\Support\Tenancy\{TenantContext, BelongsToTenant}` fails closed.
- Auth: `POST /api/v1/auth/signup` (tenant + owner, token), `login`, `logout`, `GET me`. Sanctum tokens. Throttled.
- Dashboard (`/api/v1/dashboard`, `SetTenantFromUser`): `restaurant`; `role:owner` gate for writes.
- Menu: categories + items CRUD, price in minor units (`price_minor`), image upload (jpg/png/webp ≤2MB) via `FileStorageProvider` → `LocalFileStorage` (`public` disk, `storage:link` done).
- Tables + QR: `dining_tables`; `QrTokenService` issues 32-byte token (64 hex), stores SHA-256 only, rotate = old dies, revoke. Public `GET /api/v1/t/{token}` → table + restaurant name only (404 if unknown/revoked/inactive).
- `ProviderGuard`: mock drivers refused when `APP_ENV=production` (boot check).
- Seeder `UrbanPlateSeeder` (idempotent): tenant BDT/Asia/Dhaka, 8 items, 6 tables T1–T6, 3 staff (owner/waiter/kitchen @urbanplate.test). Passwords written to `C:\Users\User\urbanplate-seed-output.txt` (local only, not in repo).
- Tests: **27 passing on PostgreSQL** (`dineflow_test`): money, tenant isolation, auth (incl. cross-tenant dashboard), menu (incl. cross-tenant + waiter 403 + image), QR (token storage, rotate/revoke, cross-tenant), seeder + mock guard.

## 3. Left (S1)
- [ ] Wire frontend to the API: `api-client`, `i18n` (EN/BN), real data (shell done by Omor, PR #2)
- [ ] Route-level CI check (none yet; Pint/Larastan later)
- [ ] Then S2: public menu via QR token, cart, OTP mock, order, kitchen polling

## 4. Errors faced (open)
- Host port 5432 is used by native Windows PostgreSQL (14, 19). Docker Postgres is on 5433. Don't stop those services without asking.
- Host-side tools use `127.0.0.1` (`backend/.env`); containers get `postgres`/`redis`/`mailpit` from compose `environment:`.

## 5. Errors solved
- No Composer → `~/bin/composer.phar` (sha256-verified) + wrapper. XAMPP PHP missing zip/pgsql/intl/sodium → `C:/Users/User/php-conf.d/dineflow.ini`.
- Laravel 13 installer adds Boost `CLAUDE.md`/`AGENTS.md` → deleted; this file is canonical.
- `pest --init` hangs on a prompt → don't run it.
- Compose `queue` had `image` without `build` → added.
- **Tests hit dev DB** (container env beats phpunit `<env>`). Fix: `tests/TestCase.php` forces `dineflow_test` and refuses non-`*_test` DBs.
- **Sanctum missing from vendor** despite `install:api` → `composer require laravel/sanctum`.
- **Route-model binding runs before tenant middleware** → every `{id}` 404'd. Fix: controllers call `Model::query()->findOrFail($id)` after middleware. Cross-tenant tests were passing vacuously before positive owner tests were added.
- **Test client reuses one app** → auth user and TenantContext leaked between requests in one test. Fix: `Tests\TestCase::call()` resets guards + scoped instances per request.
- **`User` not mass-assignable** (`tenant_id`, `role`) → set explicitly in code; factories `make()` then assign.
- **GD missing** for real image uploads → added `gd` to `docker/php/Dockerfile`.
- **Overwrote Omor's existing `frontend/` (PR #2, b201969) while scaffolding.** Restored with `git checkout -- frontend` before any commit; nothing lost. Rule: inspect the tree before creating files. Verified after restore: frozen install, typecheck, 9 tests, build all pass.
- A stuck `docker compose build` ran >30 min; killed, rebuilt with `--progress=plain` (done in <1 min).

## Dev env (Docker, Windows + Docker Desktop + WSL 2)
Secrets: `docker/.env` (`DB_PASSWORD`) and `backend/.env` (gitignored); copy from `docker/.env.example`.
```
docker compose -f docker/compose.yml up -d
docker compose -f docker/compose.yml run --rm app composer install   # first run / after composer.json change
docker compose -f docker/compose.yml exec app php artisan migrate
docker compose -f docker/compose.yml exec app php artisan db:seed --class=UrbanPlateSeeder
docker compose -f docker/compose.yml exec app php vendor/bin/pest    # PostgreSQL dineflow_test
```
URLs: API `http://localhost:8000/api/v1` · Mailpit `http://localhost:8025` · Postgres `127.0.0.1:5433`, Redis `6379`.
Vendor is in named volume `backend_vendor`. `down -v` deletes pgdata: owner approval only.

## 6. Do's / Don'ts
**Do**
- `tenant_id` NOT NULL + FK + index on every tenant table; use `BelongsToTenant`; add a cross-tenant test per endpoint **plus a positive owner test** (cross-tenant tests can pass for the wrong reason).
- Look up tenant-owned records in the controller via scoped queries after tenant middleware (not route-model binding).
- Resolve tenant server-side (auth user / QR token). Ignore client-sent tenant, price, role.
- Money = integer minor units + ISO currency (`BDT`). Totals only on backend; snapshot names/prices into `order_items`.
- Order state and payment state separate. Order: New→Accepted→Preparing→Ready→Served→Completed|Cancelled. Payment: Unpaid|Pending|Paid|Partially Paid|Failed|Refunded.
- Idempotency-Key on order submit, payment init, webhooks.
- External services behind interfaces (`FileStorageProvider` done; `PaymentGateway`, `SmsProvider`, `EmailProvider` next).
- QR = 32-byte random, hash only, revocable. Public IDs = ULID.
- Tests must run on PostgreSQL. Never replace with SQLite silently.
- Small commits; migration → backend → frontend → tests.

**Don't**
- No takeaway, pickup, delivery, addresses, riders.
- No prices/totals from the frontend; no hardcoded tax, currency or settings.
- Never mark Paid from a redirect; only server-verified.
- No secrets in git or frontend bundles; no `env()` outside config.
- Don't delete volumes, databases or project files without owner approval.
- Don't run `pest --init` or `migrate:fresh` against `dineflow`.
- Don't use raw colors in components (use theme tokens like `bg-primary`) or format money by hand (`formatMoney`).
- Don't build deferred items (see §1) until MVP ships.
- Don't paste big files or whole docs; show only failing test output.

## Frontend (Omor, PR #2 — do not overwrite)
`frontend/` pnpm workspace (Node 22+; pnpm 12 works). Data is mock until the API client exists.
Design system (2026-12-12 redesign): all looks come from theme tokens in `packages/theme`; `AppearancePanel` edits them;
glass `Assistant` in `packages/ui` takes a `respond` provider. Its replies are a **mock** (`apps/*/src/brain.ts`); real AI stays deferred.
```
cd frontend && pnpm install --frozen-lockfile
pnpm dev:customer    # http://localhost:5173  (/t/{token} resolves via API; menu shows mock data)
pnpm dev:dashboard   # http://localhost:5174
pnpm typecheck && pnpm test && pnpm build
```
