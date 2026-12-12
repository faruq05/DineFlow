# DineFlow — Feature Checklist

Updated 2026-12-12. Read top to bottom: stages run in build order. Each stage ends in a demo you can check.

**Legend**
- ✅ Done and merged to `main`
- 🔀 Done, but only on a branch or open PR (not in `main` yet)
- ⬜ Not started
- 👉 **You are here**

**Where things are right now**
- `main`: scaffold, Docker, tenancy core, login and signup, frontend UI shell, this checklist (PR #5).
- `claude/stage1-scaffold`: menu, images, tables, QR tokens, seeder, production guard. No PR yet.
- PR #4 (`claude/ui-design-system`): includes the stage1 work plus design system v2 and assistant UI.

---

## Stage 0 — Foundation ✅ (done)
Set up the project so everything else can run.
- ✅ Repo layout: `backend/` (Laravel API), `frontend/` (React apps and shared packages), `docker/`, `docs/`
- ✅ Docker dev environment: app, queue worker, nginx, PostgreSQL 17, Redis, Mailpit (fake email inbox)
- ✅ Tests run on a separate PostgreSQL database, so they never touch dev data
- ✅ Multi-tenant core: each restaurant's data is tied to its tenant, and a fail-closed guard blocks access without one
- ✅ `Money` class: stores amounts as whole minor units (e.g. paisa), never floats
- ✅ Cross-tenant leak tests: one restaurant cannot read another's data
- ✅ Project docs: CLAUDE.md, RULES, ROADMAP, DEVELOPMENT_PLAN, FUNCTIONAL_FLOWS, DECISIONS

## Stage 1 — Accounts, menu and tables (weeks 1–2) 👉 you are here
Goal: a restaurant can sign up, build its menu, and get table QR codes.
- ✅ Restaurant signup (creates the restaurant and its owner), login, logout, "who am I"
- ✅ Owner-only permission for changes; dashboard routes scoped to the user's restaurant
- ✅ Frontend UI shell (customer and dashboard) on mock data, themeable (PR #2)
- 🔀 Menu categories and items: create, edit, delete, prices in minor units
- 🔀 Menu item image upload (jpg, png, webp, max 2 MB)
- 🔀 Tables and QR tokens: random 32-byte token, stored hashed, can be rotated or revoked
- 🔀 Public table lookup from a QR token (returns table and restaurant name only)
- 🔀 Seeder: The Urban Plate demo restaurant (BDT, Dhaka time, 8 items, 6 tables, 3 staff)
- 🔀 Production guard: the app refuses to start with mock services in production
- ⬜ Wire the frontend apps to the real API (replace mock data) — needs `api-client`
- ⬜ Language support (English and Bangla) — needs `i18n`
- ⬜ Small CI check on routes and formatting
- ⬜ Dashboard screens for menu and tables (create, edit, print QR codes)
- ⬜ Platform super-admin view (list restaurants)

**Stage 1 is done when:** a new owner signs up, adds menu items with images, creates tables, and prints a QR code that opens the restaurant's menu.

## Stage 2 — Customer ordering via QR (weeks 3–4)
Goal: a diner scans a table QR and places an order that the kitchen sees live.
- ⬜ Public menu from the QR token, showing the restaurant's theme
- ⬜ Cart on the server (the app calculates totals, never the phone)
- ⬜ Guest checkout with a mock OTP code (resend cooldown included)
- ⬜ Pay-at-restaurant order, safe to submit twice (idempotency key)
- ⬜ Order records that snapshot names and prices at order time
- ⬜ Table session: one open session per table, several orders allowed
- ⬜ Order status flow: New → Accepted → Preparing → Ready → Served → Completed (or Cancelled)
- ⬜ Live order board for staff (polling)
- ⬜ Kitchen screen (polling), built on the existing mock UI

**Stage 2 is done when:** a diner orders from a phone, and the order appears on the kitchen screen and updates as staff change its status.

## Stage 3 — Bill and table close (weeks 5–6)
Goal: staff can see the running bill, record cash, close the table, and print a receipt.
- ⬜ Running bill per table, with tax and service charge from restaurant settings
- ⬜ Tax and service-charge settings (no hardcoded values)
- ⬜ Cash payment recording (payment status kept separate from order status)
- ⬜ Close table once paid
- ⬜ Receipt and kitchen ticket printing
- ⬜ Customer order tracking screen
- ⬜ Bangla translations across the apps

**Stage 3 is done when:** a table can be ordered, billed, paid in cash, and closed, with a receipt, and an end-to-end browser test passes this whole path.

## Stage 4 — Pilot and launch (weeks 7–8)
Goal: run three real restaurants safely on a server.
- ⬜ Real SMS provider for OTP (needs credentials)
- ⬜ Backups, with a tested restore
- ⬜ Server with HTTPS and a domain
- ⬜ Rate limits and audit log review
- ⬜ Security and load tests
- ⬜ Legal pages, data export and deletion
- ⬜ Pilot with three restaurants

**Stage 4 is done when:** the three pilot restaurants take live orders on the production server.

## Later stages (not started, after the MVP)
These wait until the MVP ships. Do not start them early.
1. ⬜ Online payments (SSLCommerz sandbox first, then live, needs credentials)
2. ⬜ Subscriptions and plan limits
3. ⬜ AI assistant that shares the customer's cart
4. ⬜ Embeddable widget, hosted menu page, WordPress plugin
5. ⬜ Growth tools: customer records, loyalty, coupons, reviews, WhatsApp, email campaigns
6. ⬜ Multiple branches, custom staff roles, database row-level security, live updates via Reverb
