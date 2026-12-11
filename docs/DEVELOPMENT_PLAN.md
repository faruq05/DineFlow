# DineFlow — Final Development Plan

How the build is executed. Scope and order are in `ROADMAP.md`; rules are in `CLAUDE.md`.

---

## 1. Delivery mode

| Option | Use for |
|---|---|
| **Claude Code on your machine (recommended for the build)** | Real repo work: scaffold, run Docker, Composer/npm, tests, git. It auto-reads `CLAUDE.md` |
| **Claude chat** | Planning, specs, reviews, API contracts, debugging help, documents |

The chat sandbox cannot reliably install Laravel/Composer packages (Packagist is not on its allowed network list), so it is not the place to build and run the backend. Copy this repo's `docs/` and `CLAUDE.md` into the project root and start Claude Code there.

---

## 2. Repository layout

```
dineflow/
├── CLAUDE.md
├── docs/                      # see CLAUDE.md §6
├── docker/                    # compose files, nginx, php
├── backend/                   # Laravel
│   ├── app/Modules/<Module>/  # Domain, Http, Policies, Jobs, Events, Tests
│   ├── app/Support/           # Tenancy, Money, Idempotency, Audit
│   └── database/{migrations,seeders,factories}
├── frontend/                  # pnpm workspace
│   ├── apps/customer/         # diner app (QR menu, cart, checkout, tracking, AI chat)
│   ├── apps/dashboard/        # restaurant dashboard + kitchen display route
│   └── packages/{ui,api-client,theme,i18n}
└── widget/                    # tiny embed loader (iframe mount)
```

Four front-ends are avoided: kitchen display is a route inside `dashboard`; Filament stays separate for platform admin.

---

## 3. Core technical conventions

| Area | Convention |
|---|---|
| IDs | Internal bigint PK; public ULID for anything exposed in URLs/APIs |
| Tenancy | `BelongsToTenant` trait (global scope + auto-fill `tenant_id`); `BelongsToBranch` where relevant; composite indexes start with `tenant_id`; Pest arch test fails if a tenant table lacks the trait |
| Tenant resolution | Middleware resolves from slug / verified domain / widget id / QR token → sets `TenantContext`. Queued jobs and events serialize the tenant and restore it |
| Money | Integer minor units + ISO currency; `Money` value object; currency-aware rounding |
| Pricing | Pure `BillCalculator` service (no I/O), fully unit-tested; tax rules are tenant/branch config rows with order of calculation and taxable base |
| Snapshots | `order_items` store name/options/price/tax at order time; invoice snapshot immutable |
| Idempotency | `Idempotency-Key` header; unique `(tenant_id, scope, key)`; replay returns the original result |
| State machines | Explicit transition tables for order and payment states; illegal transitions throw; every transition logged with actor |
| QR | 32-byte random token, unique, revocable, rotated on demand; URL carries token only |
| Customer session | Session token (URL / `postMessage`), **not third-party cookies** (iframe + Safari) |
| Table session | One active session per table; multiple orders per session; closed by staff after settlement |
| API | `/api/v1`, Laravel API Resources, Form Requests, consistent error envelope, OpenAPI spec generated → typed client in `packages/api-client` |
| Realtime | Reverb channels per `tenant.branch`; polling fallback on the kitchen/tracking screens |
| Config | `.env.example` with empty secrets; boot-time validation; **production refuses mock drivers** |
| Gateway secrets | Per-tenant/branch credentials encrypted at rest; "verify credentials" action; never returned to the browser |
| i18n | Translation files (EN/BN) from day one; locale-aware money/date; content translations where needed |
| Theming | Platform tokens (Midnight `#111827`, Violet `#7C3AED`, Lime `#A3E635`, Off-white `#F9FAFB`, Inter) separate from per-tenant theme JSON → CSS variables |

---

## 4. Testing strategy

| Layer | Tooling | Must cover |
|---|---|---|
| Unit | Pest | Pricing/tax/rounding, discount rules, state machines, token generation |
| Feature/API | Pest + factories | Order creation, idempotent replay, table sessions, entitlements, payment webhooks (success, fail, delayed, duplicate, invalid signature) |
| Tenant isolation | Pest harness | For each tenant resource: tenant B cannot read/list/update/delete tenant A's records; background jobs restore correct tenant |
| Architecture | Pest arch | Tenant trait present; no vendor SDK outside adapters; no `env()` outside config |
| Frontend | Vitest + Testing Library | Cart logic, checkout validation, theme rendering |
| E2E | Playwright | Scan QR → order → kitchen → bill → close (M1 gate) |
| AI | Pest + fixtures | Tools reject cross-tenant IDs, wrong prices, sold-out items, injected instructions; AI-off fallback works |
| Hardening (P10) | k6 / security review | Load on concurrent diners/orders, OTP abuse, backup restore drill |

CI blocks merges on lint, types, tests.

---

## 5. Phase 0 → M1 in detail

### Phase 0 — Foundation
- [ ] Monorepo scaffold, Docker Compose (app, Postgres, Redis, Mailpit, Nginx)
- [ ] `.env.example`, config validator, production mock-guard
- [ ] CI pipeline, Pest + Pint/Larastan, ESLint/TS strict, Vitest
- [ ] `TenantContext`, `BelongsToTenant`, leak-test harness, arch tests
- [ ] `Money`, `Idempotency`, `Audit` support classes
- [ ] Theme tokens + tenant theme config; EN/BN i18n scaffold
- [ ] Seeder: The Urban Plate (tenant, branch, tables, 8-item menu, demo staff)
- [ ] `ARCHITECTURE.md`, `DATABASE.md`, `API.md` skeletons

**Done when:** `docker compose up` gives a running app with seeded demo data and a passing CI including the leak harness.

### Phase 1 — Tenancy & setup
**Done when:** a restaurant owner can register, add a branch and staff with custom permissions, and a second tenant cannot see the first's data (tests prove it). Super-admin can list tenants.

### Phase 2 — Menu & tables
**Done when:** owner builds a full menu with variants/modifiers/allergens, prints a table QR, and the public themed menu renders from the QR token. Revoked tokens stop working.

### Phase 3 — Cart, pricing, order
**Done when:** a diner builds a cart, passes mock OTP, and submits an idempotent pay-at-restaurant order whose bill is calculated server-side and snapshotted. Double-submit creates one order.

### Phase 4 — Restaurant ops (M1 gate)
**Done when:** Playwright E2E passes: scan → order → appears live on dashboard + kitchen → status updates visible to the diner → cash recorded → table session closed. Demo recorded for owner review.

---

## 6. Session protocol

1. Read `CLAUDE.md` → `PROJECT_STATE.md` → one module spec.
2. Work one module through the gate sequence.
3. Commit in small, reviewable units.
4. Update docs + `PROJECT_STATE.md`.
5. Post any `NEEDS FROM OWNER` items in one batch.

---

## 7. Risk register

| Risk | Impact | Mitigation |
|---|---|---|
| OTP failure blocks every checkout | Lost orders | Restaurant-configurable OTP policy, resend/cooldown, clear failure UX, staff-assisted fallback; decide policy before P3 |
| Free AI models lack tool calling / rate limits | AI feature unreliable | Test tool calling in P6 week 1; deterministic search fallback; per-tenant limits; AI never on critical path |
| Merchant onboarding delays (SSLCommerz/bKash) | Online pay late | Pay-at-restaurant is default; mock gateway; per-tenant opt-in |
| Tenant data leak | Critical | 3-layer isolation, arch tests, leak harness in CI, RLS evaluated for financial tables |
| Duplicate orders/charges | Financial | Idempotency keys, unique constraints, webhook event ledger |
| Bangladesh tax/invoice compliance | Pilot blocked | Fully configurable tax engine; verify NBR requirements (including any fiscal-device rule) before pilot |
| iframe embed storage limits | Broken embed sessions | Token-based sessions, hosted-page fallback |
| Scope creep (growth tools, white-label) | M1 slips | Deferred list in `ROADMAP.md`; scope changes go through `DECISIONS.md` |
| Capacity unknown | Slow at peak | No fixed claims; load tests in P10; read-replica/reporting split later |
| Free-tier assumptions change | Surprise cost | Adapters; usage logs; budgets before paid enablement |

---

## 8. Production transition gate (before paying restaurants)

Brand/domain final · hosting + HTTPS + DNS · backups **and restore tested** · tenant-isolation tests green · rate limits + audit logs reviewed · real payment webhooks + reconciliation verified · SMS sender-ID/OTP live · email domain (SPF/DKIM/DMARC) · AI budgets set · legal docs reviewed · export/deletion tested · load + security tests · small pilot first.
