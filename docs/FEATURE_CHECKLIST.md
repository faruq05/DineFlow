# DineFlow — Feature Checklist (install → finalisation)

Snapshot: 2026-12-12. `[x]` = done, `[ ]` = left. An item is ticked only if code or docs show it.

**Where things live (not all merged yet):**
- `main` — scaffold, Docker, tenancy core, auth/signup, frontend UI shell (PR #2, #3 merged).
- `claude/stage1-scaffold` — **ahead of `main`**: menu CRUD + images, tables + QR tokens, seeder, production mock guard (no open PR yet).
- PR #4 `claude/ui-design-system` (open) — includes the stage1 work above plus design system v2, theme customization panel, draggable assistant UI (frontend only, mock data).

Legend: ✅ merged to `main` · 🔀 on a branch/PR only · ⬜ not started

---

## 0. Installation & foundation (P0)
- [x] ✅ Monorepo layout (`backend/`, `frontend/`, `docker/`, `docs/`)
- [x] ✅ Docker Compose: app (php-fpm), queue, nginx, Postgres 17, Redis 7, Mailpit
- [x] ✅ Laravel 13 API-only + Sanctum + Pest 4; tests run on PostgreSQL `dineflow_test` (dev DB protected)
- [x] ✅ `TenantContext`, `BelongsToTenant` (fails closed), `SetTenantFromUser` middleware
- [x] ✅ `Money` value object (minor units)
- [x] ✅ Tenant isolation test harness (cross-tenant leak tests)
- [x] ✅ Docs: CLAUDE.md, RULES, ROADMAP, DEVELOPMENT_PLAN, FUNCTIONAL_FLOWS, DECISIONS
- [x] 🔀 Seeder: The Urban Plate (BDT, Asia/Dhaka, 8 items, 6 tables, 3 staff)
- [x] 🔀 Production guard: refuse mock drivers when `APP_ENV=production`
- [x] 🔀 `FileStorageProvider` interface + local adapter
- [ ] ⬜ `.env.example` config validation at boot (beyond the mock guard)
- [ ] ⬜ CI pipeline (lint, types, tests block merges)
- [ ] ⬜ Pint / Larastan; ESLint strict
- [ ] ⬜ Pest arch tests (tenant trait present, no vendor SDK outside adapters, no `env()` outside config)
- [ ] ⬜ `Idempotency` support class
- [ ] ⬜ `Audit` support class / audit log
- [ ] ⬜ `ARCHITECTURE.md`, `DATABASE.md`, `API.md` skeletons; OpenAPI spec
- [ ] ⬜ Playwright E2E setup

## 1. Frontend foundation
- [x] ✅ pnpm workspace: `apps/customer`, `apps/dashboard`, `packages/{theme,ui,mocks}`
- [x] ✅ Themeable UI shell on mock data (customer menu/cart, dashboard bills/kitchen/branding) — PR #2
- [x] 🔀 Design system v2, theme customization panel, fonts, presets — PR #4
- [x] 🔀 Draggable glass assistant UI + staff assistant (mock engine only) — PR #4
- [ ] ⬜ `packages/api-client` (typed client from OpenAPI)
- [ ] ⬜ `packages/i18n` (EN/BN) and locale-aware money/date
- [ ] ⬜ Wire customer + dashboard apps to the real API (replace mocks)
- [ ] ⬜ Frontend tests beyond theme/UI units (cart, checkout validation)
- [ ] ⬜ Merge PR #4; open PR for `claude/stage1-scaffold` backend work

## 2. Tenancy, auth & setup (P1)
- [x] ✅ Auth: restaurant signup (tenant + owner), login, logout, `me` (Sanctum, throttled)
- [x] ✅ Tenant-scoped dashboard route; cross-tenant auth test
- [x] 🔀 `role:owner` gate for writes (`EnsureRole`)
- [ ] ⬜ Staff management (invite/create waiter + kitchen users)
- [ ] ⬜ Restaurant settings screen/API (currency, timezone, locale, tax, service charge)
- [ ] ⬜ Tenant/slug resolver for public pages
- [ ] ⬜ Platform super-admin (list tenants) — minimal admin
- [ ] ⬜ Password reset / email via Mailpit

## 3. Menu & tables (P2)
- [x] 🔀 Categories + items CRUD (price in minor units), tenant-isolated, tested
- [x] 🔀 Image upload (jpg/png/webp ≤2MB) on local disk
- [x] 🔀 Tables (`dining_tables`) + QR tokens (32-byte random, SHA-256 stored, rotate, revoke)
- [x] 🔀 Public `GET /api/v1/t/{token}` resolves table + restaurant name
- [ ] ⬜ Dashboard UI for menu CRUD wired to API
- [ ] ⬜ Table management UI + printable QR codes
- [ ] ⬜ Public menu endpoint (items/categories by QR token) + themed customer menu from real data
- [ ] ⬜ Item availability / sold-out toggle
- [ ] ⬜ Variants, modifiers, allergens (deferred/optional for MVP — confirm)

## 4. Cart, order & OTP (S2 / P3)
- [ ] ⬜ Server-side cart + price calculation (no frontend totals)
- [ ] ⬜ Mock OTP (guest checkout) with resend/cooldown
- [ ] ⬜ Idempotent order submit (`Idempotency-Key`), pay-at-restaurant
- [ ] ⬜ Order + order_items snapshot (name/price at order time)
- [ ] ⬜ Table session (one active per table, multiple orders)
- [ ] ⬜ Order state machine (New→Accepted→Preparing→Ready→Served→Completed|Cancelled) with logged transitions

## 5. Restaurant operations (S2–S3 / P4)
- [ ] ⬜ Live order dashboard (polling)
- [ ] ⬜ Kitchen display (polling) — UI exists on mock data only
- [ ] ⬜ Accept/reject/cancel orders
- [ ] ⬜ Customer on-screen order tracking
- [ ] ⬜ Running bill per table session
- [ ] ⬜ Cash payment recording (payment state separate from order state)
- [ ] ⬜ Close table / session
- [ ] ⬜ Receipt + kitchen ticket
- [ ] ⬜ Tax / service-charge settings and bill calculator (`BillCalculator`, unit-tested)
- [ ] ⬜ EN/BN translations in apps
- [ ] ⬜ **M1 gate:** Playwright E2E scan → order → kitchen → bill → close

## 6. Pilot & production readiness (S4 / P10)
- [ ] ⬜ Real SMS provider (`NEEDS CREDENTIALS`)
- [ ] ⬜ Backups + restore drill
- [ ] ⬜ VPS, HTTPS, DNS, production config
- [ ] ⬜ Rate limits and audit-log review
- [ ] ⬜ Load + security tests
- [ ] ⬜ Legal docs, data export/deletion
- [ ] ⬜ Pilot with 3 restaurants

## 7. After MVP (deferred — do not build before M1)
- [ ] ⬜ Online payments: gateway interface, mock gateway, webhooks, SSLCommerz sandbox/live (`NEEDS CREDENTIALS`), refunds
- [ ] ⬜ Subscriptions / plans / usage metering
- [ ] ⬜ AI assistant backend (provider interface, tenant-scoped tools, shared cart)
- [ ] ⬜ Embeds / iframe widget / hosted page / WordPress plugin
- [ ] ⬜ Growth: CRM, loyalty, coupons, feedback, WhatsApp, email automation
- [ ] ⬜ Multi-branch, custom roles/permissions, Postgres RLS, Reverb realtime
