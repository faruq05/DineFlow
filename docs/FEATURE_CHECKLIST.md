# DineFlow — Development Plan & Feature Checklist

Single tracker for the build. Source of the phase plan: `docs/DEVELOPMENT_PLAN.md` and `docs/ROADMAP.md` (project library).
Updated 2026-12-13 (after the CI fixes and the GitGuardian false-positive review) · working branch **`dev`** · `main` only gets stable milestones.

The **main frontend design** is the one on PR #8 (decided by Omor). Every new screen must match it until Omor changes it.

Legend: ✅ done · 🔄 in progress · ⬜ to do · 🧑 needs you (credentials, decision)

---

## Status at a glance
| Stage | Scope | Status |
|---|---|---|
| S1 (wk 1–2) | Scaffold, Docker, auth, menu + images, tables + QR, seed | ✅ done |
| S2 (wk 3–4) | Public menu via QR, cart, order, mock OTP, live kitchen | ✅ done |
| S3 (wk 5–6) | Running bill, cash, close table, receipt, EN/BN, tax settings | ✅ built · ⬜ end-to-end (M1) test |
| S4 (wk 7–8) | Pilot 3 restaurants, real SMS, backups, VPS | 🟨 🧑 |
| After | SSLCommerz → subscriptions → AI | ⬜ deferred |

Tests: 45 backend tests passing on PostgreSQL · frontend 33 tests passing · both builds pass.
Checked by hand on localhost: QR link → order with mock OTP → diner tracking, platform admin list, and both apps in Bangla.

---

## 0. Foundation (Phase 0)
- ✅ **Monorepo layout** — `backend/` (Laravel), `frontend/` (pnpm), `docker/`, `docs/`.
- ✅ **Docker dev stack** — app (php-fpm), queue, Nginx on :8000, Postgres 17 on host :5433 (5432 is taken by Windows Postgres), Redis, Mailpit on :8025.
- ✅ **Laravel 13 API + Sanctum + Pest 4** — tests run on PostgreSQL `dineflow_test`; the test base refuses any non-`_test` database.
- ✅ **Tenancy core** — `TenantContext` (fails closed), `BelongsToTenant` (adds tenant scope and fills tenant_id), `SetTenantFromUser` middleware.
- ✅ **Money** — integer minor units; basis-point percent, rounded half-up.
- ✅ **Tenant-isolation harness** — cross-tenant tests on auth, menu and QR endpoints, each with a positive owner check.
- ✅ **Seeder: The Urban Plate** — BDT, Asia/Dhaka, 31 dishes with photos, 12 tables, 6 staff, demo orders outside production. Idempotent.
- ✅ **Production mock guard** — `ProviderGuard` refuses `mock` SMS/payment drivers when `APP_ENV=production`.
- ✅ **FileStorageProvider** — interface plus local adapter (S3 later).
- ✅ **Production settings check at boot** — refuses debug mode, a missing key or database password, and a non-https QR address.
- ✅ **CI pipeline** — `.github/workflows/ci.yml`: style, analysis, tests and builds. Making it required before merge is a GitHub setting. 🧑
- ✅ **Pint, Larastan (level 5), ESLint strict** — 30 older Larastan findings are baselined in `backend/phpstan-baseline.neon`.
- ✅ **Architecture tests** — tenant trait on tenant models, no `env()` outside config, no HTTP calls in modules.
- ✅ **Idempotency** — `App\Support\Idempotency` reads `Idempotency-Key` and replays or refuses; used by order submit and payments. Webhooks will use it when a real gateway is added.
- ✅ **Activity log** — orders, payments, refunds and cancellations with who did them.
- ✅ **ARCHITECTURE, DATABASE, API docs** and `docs/openapi.json` (endpoints and roles; no response schemas yet).
- ✅ **Playwright E2E setup** — `frontend/e2e`, with its own database (`api-e2e` in compose); runs in CI.

## 1. Frontend (Omor's work, PR #2 and PR #4)
- ✅ **pnpm workspace** — `apps/customer`, `apps/dashboard`, `packages/{theme,ui,mocks,api-client,i18n}`.
- ✅ **Themeable UI shell on mock data** — customer menu/cart; dashboard bills, kitchen, branding (PR #2).
- ✅ **Design system v2** — theme tokens, appearance panel, fonts, presets (PR #4).
- ✅ **Glass assistant UI** — draggable, staff assistant, mock engine only (PR #4). Real AI is deferred.
- ✅ **Font pins** — fraunces 5.2.9 and inter 5.2.8, to pass the one-day release-age policy.
- ✅ **`packages/api-client`** — one typed request client for both apps (not generated from OpenAPI yet).
- ✅ **`packages/i18n`** — English/Bangla switch in both apps, Bangla money and dates, Bangla dish and category names. Restaurant-written text and server error messages stay as written.
- ✅ **Wire both apps to the real API** — diner menu, cart, OTP, order and tracking; staff sign-in, board, bills, tables, branding.
- ⬜ **More frontend tests** — cart logic and checkout validation.

## 2. Tenancy, auth & setup (Phase 1)
- ✅ **Restaurant signup** — creates tenant and owner in one transaction; ignores client role and tenant.
- ✅ **Login, logout, `me`** — Sanctum tokens, throttled.
- ✅ **Dashboard route** — tenant comes only from the authenticated user.
- ✅ **Owner-only writes** — `role:owner` middleware; waiters and kitchen can read.
- ✅ **Staff accounts** — owner creates waiter and kitchen accounts.
- ✅ **Restaurant settings API** — name, currency, locale, timezone, service charge, tax and theme (owner only).
- ✅ **Public slug resolver** — `/r/{web-name}` shows the restaurant and its menu; the owner changes the name or switches the page off.
- ✅ **Platform admin (minimal)** — list of all restaurants with counts; `php artisan dineflow:make-admin {email}`.
- ✅ **Password reset** — emailed one-time link (60 min), signs out other devices. Mailpit locally; SMTP in production.

## 3. Menu & tables (Phase 2)
- ✅ **Sizes, add-ons and allergens** — per dish: a size sets the price, add-ons add to it, with least/most picks and an on/off switch per group and choice. Each restaurant keeps its own allergen list; guests and staff see a dish's allergens.
- ✅ **Categories and items CRUD** — price in minor units, tenant-isolated.
- ✅ **Image upload** — jpg/png/webp up to 2 MB, stored on local disk.
- ✅ **Table management API** — create tables; `dining_tables`.
- ✅ **QR tokens** — 32 random bytes; only the SHA-256 is stored; raw token shown once; rotate and revoke.
- ✅ **Public table lookup** — `GET /api/v1/t/{token}` returns table and restaurant name only.
- ✅ **Dashboard table UI** — add tables, create QR links.
- ✅ **Dashboard menu editor** — add and edit dishes, photos, option groups.
- ✅ **Printable QR codes** — per table.
- ✅ **Public menu endpoint** — items by QR token; customer app shows the real menu and the restaurant's saved theme.
- ✅ **Sold-out toggle**.

## 4. Cart, order & OTP (Phase 3 / S2)
- ✅ **Server-side cart and pricing** — totals computed only on the backend (`quote` and order submit).
- ✅ **Mock OTP for guest checkout** — 6-digit code, 5 minutes, 5 tries, 60s resend. Code shown on screen in test mode.
- ✅ **Idempotent order submit** — `Idempotency-Key`; pay at restaurant.
- ✅ **Order and order_items snapshot** — names, prices and choices at order time.
- ✅ **Table session** — one open session per table. It is closed in Stage 3.
- ✅ **Order state machine** — New → Accepted → Preparing → Ready → Served → Completed | Cancelled, with logged transitions.

## 5. Restaurant operations (Phase 4 / S2–S3)
- ✅ **Live order board** — polls every 4 seconds.
- ✅ **Kitchen display** — same board, on live data.
- ✅ **Accept, reject, cancel** — orders from the board.
- ✅ **Customer order tracking** — status on the diner's phone, polls every 5 seconds.
- ✅ **Running bill** per table session.
- ✅ **Cash payment** — payment state kept separate from order state.
- ✅ **Close table** — ends the session.
- ✅ **Receipt and kitchen ticket**.
- ✅ **Taxes and charges** — each restaurant adds its own lines (name, rate, on the food price or on food plus the lines above), up to 6, in Settings.
- ✅ **EN/BN translations** — in both apps.
- ✅ **M1 gate** — Playwright test passes: scan → order → kitchen → cash → table closed.

## 6. Pilot & production (Phase 10 / S4)
- ⬜ **Real SMS provider** — 🧑 NEEDS CREDENTIALS.
- ✅ **Backups and restore drill** — `docker/backup.sh`, `docker/restore-drill.sh`; nightly schedule and off-server copy to set up on the server.
- 🟨 **VPS, HTTPS, DNS, production config** — images and HTTPS config in `docker/prod/`, rehearsed locally (`docs/DEPLOY.md`). 🧑 server and domains.
- ⬜ **Rate limits and audit-log review**.
- ⬜ **Load and security tests**.
- ⬜ **Legal docs, data export and deletion**.
- ⬜ **Pilot with 3 restaurants** — 🧑 choose the restaurants.

## 7. After MVP (deferred — don't build before M1)
- 🔄 **Online payments** — test gateway only; webhooks and SSLCommerz to do. 🧑 credentials.
- ⬜ **Subscriptions and plans** — usage metering.
- ⬜ **AI assistant backend** — provider interface, tenant-scoped tools.
- ⬜ **Embeds, hosted page, WordPress plugin**.
- ⬜ **Growth tools** — CRM, loyalty, coupons, feedback, WhatsApp, email automation.
- ⬜ **Multi-branch, custom roles, Postgres RLS, Reverb realtime**.

---

## Branches
- `main` — stable milestones only.
- `dev` — working branch, includes the PR #8 design, platform admin, API client and English/Bangla.
- `claude/project-thread-o2i5cg` — PR #8's branch, same commits as `dev`.
- `claude/stage1-scaffold`, `claude/stitch-ui`, `claude/ui-design-system`, `claude/ui-shell`, `claude/project-thread-flu3n9` — older branches, kept until you say to delete them.
