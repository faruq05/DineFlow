# DineFlow — Development Plan & Feature Checklist

Single tracker for the build. Source of the phase plan: `docs/DEVELOPMENT_PLAN.md` and `docs/ROADMAP.md` (project library).
Updated 2026-12-12 · working branch **`dev`** · `main` only gets stable milestones.

Legend: ✅ done (on `dev`) · 🔄 in progress · ⬜ to do · 🧑 needs you (credentials, decision)

---

## Status at a glance
| Stage | Scope | Status |
|---|---|---|
| S1 (wk 1–2) | Scaffold, Docker, auth, menu + images, tables + QR, seed | ✅ backend done · frontend shell done · wiring to API 🔄 |
| S2 (wk 3–4) | Public menu via QR, cart, order, mock OTP, live kitchen | ⬜ next |
| S3 (wk 5–6) | Running bill, cash, close table, receipt, EN/BN, tax settings | ⬜ |
| S4 (wk 7–8) | Pilot 3 restaurants, real SMS, backups, VPS | ⬜ 🧑 |
| After | SSLCommerz → subscriptions → AI | ⬜ deferred |

Tests: 27 backend tests passing on PostgreSQL · frontend 26 tests passing · both builds pass.

---

## 0. Foundation (Phase 0)
- ✅ **Monorepo layout** — `backend/` (Laravel), `frontend/` (pnpm), `docker/`, `docs/`.
- ✅ **Docker dev stack** — app (php-fpm), queue, Nginx on :8000, Postgres 17 on host :5433 (5432 is taken by Windows Postgres), Redis, Mailpit on :8025.
- ✅ **Laravel 13 API + Sanctum + Pest 4** — tests run on PostgreSQL `dineflow_test`; the test base refuses any non-`_test` database.
- ✅ **Tenancy core** — `TenantContext` (fails closed), `BelongsToTenant` (adds tenant scope and fills tenant_id), `SetTenantFromUser` middleware.
- ✅ **Money** — integer minor units; basis-point percent, rounded half-up.
- ✅ **Tenant-isolation harness** — cross-tenant tests on auth, menu and QR endpoints, each with a positive owner check.
- ✅ **Seeder: The Urban Plate** — BDT, Asia/Dhaka, 8 menu items, 6 tables, owner/waiter/kitchen accounts. Idempotent.
- ✅ **Production mock guard** — `ProviderGuard` refuses `mock` SMS/payment drivers when `APP_ENV=production`.
- ✅ **FileStorageProvider** — interface plus local adapter (S3 later).
- ⬜ **`.env` validation at boot** — check required keys beyond the mock guard.
- ⬜ **CI pipeline** — lint, types and tests must pass before merge.
- ⬜ **Pint / Larastan; ESLint strict** — static analysis for backend and frontend.
- ⬜ **Pest architecture tests** — tenant trait present, no vendor SDK outside adapters, no `env()` outside config.
- ⬜ **Idempotency support class** — `Idempotency-Key` storage with unique (tenant, scope, key).
- ⬜ **Audit log** — record financial and admin actions with actor.
- ⬜ **ARCHITECTURE / DATABASE / API docs** and OpenAPI spec.
- ⬜ **Playwright E2E setup** — needed for the M1 gate.

## 1. Frontend (Omor's work, PR #2 and PR #4)
- ✅ **pnpm workspace** — `apps/customer`, `apps/dashboard`, `packages/{theme,ui,mocks}`.
- ✅ **Themeable UI shell on mock data** — customer menu/cart; dashboard bills, kitchen, branding (PR #2).
- ✅ **Design system v2** — theme tokens, appearance panel, fonts, presets (PR #4).
- ✅ **Glass assistant UI** — draggable, staff assistant, mock engine only (PR #4). Real AI is deferred.
- ✅ **Font pins** — fraunces 5.2.9 and inter 5.2.8, to pass the one-day release-age policy.
- ⬜ **`packages/api-client`** — typed client, generated from the OpenAPI spec.
- ⬜ **`packages/i18n`** — EN/BN strings, locale-aware money and dates.
- ⬜ **Wire both apps to the real API** — replace mock data. Start with the menu and QR pages.
- ⬜ **More frontend tests** — cart logic and checkout validation.

## 2. Tenancy, auth & setup (Phase 1)
- ✅ **Restaurant signup** — creates tenant and owner in one transaction; ignores client role and tenant.
- ✅ **Login, logout, `me`** — Sanctum tokens, throttled.
- ✅ **Dashboard route** — tenant comes only from the authenticated user.
- ✅ **Owner-only writes** — `role:owner` middleware; waiters and kitchen can read.
- ⬜ **Staff management** — owner creates waiter and kitchen accounts.
- ⬜ **Restaurant settings API** — currency, timezone, locale, tax and service charge.
- ⬜ **Public slug resolver** — for restaurant pages.
- ⬜ **Platform admin (minimal)** — list tenants; Filament later.
- ⬜ **Password reset** — via Mailpit locally.

## 3. Menu & tables (Phase 2)
- ✅ **Categories and items CRUD** — price in minor units, tenant-isolated.
- ✅ **Image upload** — jpg/png/webp up to 2 MB, stored on local disk.
- ✅ **Table management API** — create tables; `dining_tables`.
- ✅ **QR tokens** — 32 random bytes; only the SHA-256 is stored; raw token shown once; rotate and revoke.
- ✅ **Public table lookup** — `GET /api/v1/t/{token}` returns table and restaurant name only.
- ⬜ **Dashboard menu and table UI** — wired to the API.
- ⬜ **Printable QR codes** — per table.
- ⬜ **Public menu endpoint** — items by QR token, themed customer menu from real data.
- ⬜ **Sold-out toggle** — `is_available` in the UI.
- ⬜ **Variants, modifiers, allergens** — deferred unless you confirm they're needed for MVP. 🧑

## 4. Cart, order & OTP (Phase 3 / S2)
- ⬜ **Server-side cart and pricing** — totals computed only on the backend.
- ⬜ **Mock OTP for guest checkout** — resend and cooldown.
- ⬜ **Idempotent order submit** — `Idempotency-Key`; pay at restaurant.
- ⬜ **Order and order_items snapshot** — names and prices at order time.
- ⬜ **Table session** — one active per table, several orders each.
- ⬜ **Order state machine** — New → Accepted → Preparing → Ready → Served → Completed | Cancelled, with logged transitions.

## 5. Restaurant operations (Phase 4 / S2–S3)
- ⬜ **Live order board** — polling every few seconds.
- ⬜ **Kitchen display** — polling; UI exists on mock data.
- ⬜ **Accept, reject, cancel** orders.
- ⬜ **Customer order tracking** — status on the diner's phone.
- ⬜ **Running bill** per table session.
- ⬜ **Cash payment** — payment state kept separate from order state.
- ⬜ **Close table** — ends the session.
- ⬜ **Receipt and kitchen ticket**.
- ⬜ **Tax and service-charge settings** — `BillCalculator` service, unit-tested.
- ⬜ **EN/BN translations** — in both apps.
- ⬜ **M1 gate** — Playwright E2E: scan → order → kitchen → bill → close.

## 6. Pilot & production (Phase 10 / S4)
- ⬜ **Real SMS provider** — 🧑 NEEDS CREDENTIALS.
- ⬜ **Backups and restore drill**.
- ⬜ **VPS, HTTPS, DNS, production config** — 🧑 hosting choice.
- ⬜ **Rate limits and audit-log review**.
- ⬜ **Load and security tests**.
- ⬜ **Legal docs, data export and deletion**.
- ⬜ **Pilot with 3 restaurants** — 🧑 choose the restaurants.

## 7. After MVP (deferred — don't build before M1)
- ⬜ **Online payments** — gateway interface, mock gateway, webhooks, SSLCommerz. 🧑 credentials.
- ⬜ **Subscriptions and plans** — usage metering.
- ⬜ **AI assistant backend** — provider interface, tenant-scoped tools.
- ⬜ **Embeds, hosted page, WordPress plugin**.
- ⬜ **Growth tools** — CRM, loyalty, coupons, feedback, WhatsApp, email automation.
- ⬜ **Multi-branch, custom roles, Postgres RLS, Reverb realtime**.

---

## Branches
- `main` — stable milestones only. Currently at the PR #6 frontend.
- `dev` — working branch: Stage 1 backend, PR #4 frontend, font pins.
- `claude/stage1-scaffold` — kept as a separate branch, identical to `dev` for Stage 1.
- `claude/ui-shell` — has one commit not in `main` or `dev`; not yet reviewed.
