# DineFlow — Feature Checklist

Updated 2026-12-13, after PRs #4, #5 and #6. Stages run in build order. Each stage ends with a check you can run.

**Legend**
- ✅ Done and on `main`
- 🟡 In progress, or done on a branch but not yet on `main`
- 🔴 Needs to be built

**Current position:** Stage 1 is in progress 🟡. The backend is on `main`. The design-system frontend is on `claude/stage1-scaffold` and needs merging to `main`. The next build item is wiring the frontend to the API.

---

## Stage 0 — Foundation ✅
Set up the project so everything else can run.
- ✅ Repo layout: `backend/` (Laravel API), `frontend/` (React apps and shared packages), `docker/`, `docs/`
- ✅ Docker dev environment: app, queue worker, nginx, PostgreSQL 17, Redis, Mailpit (fake email inbox)
- ✅ Tests run on a separate PostgreSQL database, so they never touch dev data
- ✅ Multi-tenant core: each restaurant's data is tied to its tenant; access without a tenant is blocked
- ✅ `Money` class: whole minor units, never floats
- ✅ Cross-tenant leak tests: one restaurant cannot read another's data
- ✅ Project docs: CLAUDE.md, RULES, ROADMAP, DEVELOPMENT_PLAN, FUNCTIONAL_FLOWS, DECISIONS, this checklist
- 🔴 Config validation at boot for `.env` values (beyond the mock guard)
- 🔴 CI pipeline: lint, types and tests must pass before merge
- 🔴 Pint, Larastan, ESLint (strict) and architecture tests (no `env()` outside config, no vendor SDK outside adapters)
- 🔴 Idempotency support class (`Idempotency-Key` header)
- 🔴 Audit log support class

## Stage 1 — Accounts, menu and tables (weeks 1–2) 🟡 in progress
Goal: a restaurant signs up, builds its menu, and gets table QR codes.

**Accounts**
- ✅ Restaurant signup (creates restaurant and owner), login, logout, "who am I"
- ✅ Owner-only changes; dashboard routes scoped to the user's restaurant
- 🔴 Staff management: create waiter and kitchen accounts
- 🔴 Restaurant settings API: currency, timezone, locale

**Menu**
- ✅ Menu categories: create, edit, delete (`main`)
- ✅ Menu items: create, edit, delete, price in minor units (`main`)
- ✅ Item image upload: jpg, png, webp, max 2 MB, stored locally (`main`)
- ✅ Cross-tenant and waiter-blocked menu tests (`main`)
- 🔴 Sold-out / availability toggle
- 🔴 Dashboard screens for menu CRUD (wired to the API)

**Tables and QR**
- ✅ Tables with QR tokens: 32-byte random, stored hashed, rotate, revoke (`main`)
- ✅ Public lookup from a QR token: returns table and restaurant name only, 404 if revoked (`main`)
- 🔴 Dashboard screens for tables, with printable QR codes

**Demo data and safety**
- ✅ Seeder: The Urban Plate (BDT, Dhaka time, 8 items, 6 tables, 3 staff) (`main`)
- ✅ Production guard: app refuses to boot with mock services in production (`main`)

**Frontend**
- ✅ Themeable UI shell for customer and dashboard, on mock data (PR #2, `main`)
- 🟡 Design system v2, theme panel, draggable assistant UI (PR #4, merged into `claude/stage1-scaffold`, not yet `main`)
- 🔴 `packages/api-client`: typed client for the real API
- 🔴 `packages/i18n`: English and Bangla, locale-aware money and dates
- 🔴 Wire customer and dashboard apps to the real API (replace mock data)

**Admin**
- 🔴 Super-admin: list restaurants (minimal)

**Stage 1 is done when:** a new owner signs up, adds menu items with images, creates tables, and prints a QR code that opens the restaurant's menu on the real API.

## Stage 2 — Customer ordering via QR (weeks 3–4)
Goal: a diner scans a table QR and places an order the kitchen sees live.
- 🔴 Public menu endpoint from the QR token (categories and items)
- 🔴 Customer menu screen wired to real data, with the restaurant's theme
- 🔴 Server-side cart: the server calculates totals, never the phone
- 🔴 Guest checkout with mock OTP (resend cooldown)
- 🔴 Order submit with `Idempotency-Key`: a double-tap makes one order
- 🔴 Pay-at-restaurant order
- 🔴 Order records snapshot names and prices at order time
- 🔴 Table session: one open per table, several orders allowed
- 🔴 Order status flow: New → Accepted → Preparing → Ready → Served → Completed (or Cancelled), each change logged
- 🔴 Live order board for staff (polling)
- 🔴 Kitchen screen (polling), replacing the mock data

**Stage 2 is done when:** a diner orders from a phone, and the order appears on the kitchen screen and updates as staff change its status.

## Stage 3 — Bill and table close (weeks 5–6)
Goal: staff see the running bill, record cash, close the table, and print a receipt.
- 🔴 Running bill per table, with tax and service charge from restaurant settings
- 🔴 Tax and service-charge settings (no hardcoded values)
- 🔴 Cash payment recording (payment status kept separate from order status)
- 🔴 Close table once paid
- 🔴 Receipt and kitchen ticket printing
- 🔴 Customer order-tracking screen
- 🔴 Bangla across the apps

**Stage 3 is done when:** a table is ordered, billed, paid in cash and closed, with a receipt, and an end-to-end browser test passes that path.

## Stage 4 — Pilot and launch (weeks 7–8)
Goal: run three real restaurants safely on a server.
- 🔴 Real SMS provider for OTP (needs credentials)
- 🔴 Backups, with a tested restore
- 🔴 Server with HTTPS and a domain
- 🔴 Rate limits and audit-log review
- 🔴 Security and load tests
- 🔴 Legal pages, data export and deletion
- 🔴 Pilot with three restaurants

**Stage 4 is done when:** three pilot restaurants take live orders on the production server.

## Later stages (after the MVP, do not start early)
1. 🔴 Online payments: SSLCommerz sandbox, then live (needs credentials)
2. 🔴 Subscriptions and plan limits
3. 🔴 AI assistant sharing the customer's cart (the current assistant is a mock)
4. 🔴 Embeddable widget, hosted menu page, WordPress plugin
5. 🔴 Growth tools: customer records, loyalty, coupons, reviews, WhatsApp, email campaigns
6. 🔴 Multiple branches, custom staff roles, database row-level security, live updates via Reverb
