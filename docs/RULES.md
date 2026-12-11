# DineFlow — Project Instructions

> **Read order every session:** this file → `docs/PROJECT_STATE.md` → the one module spec you are working on.
> **Source of truth:** `docs/spec/DineFlow_Final_Product_and_Technical_Specification.md`.
> `docs/spec/DineFlow_Project_Resources_and_Integration_Strategy.md` is secondary. **If they conflict, the Product Spec wins.**

---

## 1. Product

DineFlow is a centrally hosted, **multi-tenant, QR-first, dine-in-only** restaurant SaaS. Diners scan a table QR, browse an interactive menu (optionally with an AI assistant), submit an order, and restaurants run orders, kitchen, tables, bills, customers and reports.

**Hard exclusion:** no takeaway, pickup or delivery. Never build delivery fees, addresses, riders or pickup flows.

| Layer | Choice |
|---|---|
| Backend | Laravel (modular monolith), PostgreSQL, Redis, queues, scheduler, versioned REST (`/api/v1`) |
| Customer + restaurant UI | React, TypeScript, Vite, Tailwind (one monorepo, shared UI package) |
| Platform admin | Filament |
| Realtime | Laravel Reverb (polling fallback) |
| Auth | Sanctum |
| Infra | Docker, Nginx, S3-compatible storage, automated + tested backups |
| Market | Bangladesh first (BDT, English + Bengali), international-ready |

---

## 2. Final Decisions (do not re-debate; see `docs/DECISIONS.md`)

| Topic | Decision |
|---|---|
| Deployment | One central multi-tenant platform; dedicated hosting only as enterprise option |
| Tenancy | Shared DB. Keys: **`tenant_id`** (restaurant account) + **`branch_id`** where relevant |
| Customer access | Guest ordering. Name + **verified phone** collected just before checkout; email optional |
| Payment model | **Each restaurant uses its own gateway merchant account.** DineFlow never collects or holds restaurant money |
| Default payment | Pay-at-restaurant. Online gateways are per-tenant/branch opt-in |
| First real gateway | SSLCommerz (covers bKash/Nagad/Rocket/cards) |
| Delivery surfaces | Hosted branded page + sandboxed iframe embed (later: WordPress plugin, custom domains) |
| Notifications | Order progress shown on the customer's phone screen. SMS/WhatsApp/email are optional extras |
| AI | Assistant + visual menu share one cart. AI is optional and never authoritative |
| Dev approach | Free-first: mock adapters, Mailpit, local storage, OpenRouter free / Ollama |

---

## 3. Non-Negotiable Rules

**Tenancy & security**
1. Every tenant-owned table: `tenant_id` NOT NULL, FK, indexed. Branch-scoped tables also `branch_id`.
2. Isolation via 3 layers: global scope + policies/middleware + DB constraints. Evaluate Postgres RLS for financial tables.
3. Tenant is resolved from verified domain / slug / widget id / QR token. **Never trust a client-sent tenant, branch, price or permission.**
4. Every endpoint, job and event carries tenant context. Every new endpoint gets a cross-tenant leak test.
5. QR tokens: random, unguessable, revocable, mapped server-side. Never put editable IDs in URLs.
6. No secrets in frontend bundles or git. Gateway credentials are encrypted at rest.

**Money & state**
7. Prices, taxes, discounts and totals are computed **only on the backend**; stored as integer minor units + ISO currency.
8. Immutable order/invoice snapshots (names, options, prices, taxes).
9. **Order state and payment state are independent.** Never conflate them.
   - Order: `New → Accepted → Preparing → Ready → Served → Completed | Cancelled`
   - Payment: `Unpaid | Pending | Paid | Partially Paid | Failed | Refunded`
10. Online payment is `Paid` only after **server-side verification** (signed webhook or provider status API). Redirects are never proof.
11. Idempotency keys on order submission, payment initiation, webhooks, points and coupons. Use DB transactions + locks.
12. Financial and admin actions are audited.

**Integrations**
13. Every external service sits behind an interface: `AIProvider`, `PaymentGateway`, `SmsProvider`, `EmailProvider`, `WhatsAppProvider`, `FileStorageProvider`. Vendor SDKs live only in adapters.
14. Mocks are first-class, clearly labelled, and **rejected in production** (fail visibly; never silently fall back).
15. Never claim a payment/message succeeded unless the provider or a controlled test simulation says so.
16. Mark anything needing real credentials as `NEEDS CREDENTIALS`.

**Product behaviour**
17. AI failure must never disable manual menu ordering. AI cannot set prices, apply discounts, grant points or mark payments.
18. Marketing consent is separate from order processing; store purpose, source, timestamp, policy version.
19. Plan limits/entitlements live in data, enforced centrally. Never hardcode tax rates, currency, loyalty rules, plan prices or restaurant settings.
20. Menu browsing/ordering must work if AI, SMS or marketing providers are down.

---

## 4. Modules (`backend/app/Modules/`)

`Tenancy · Domains · Branches · StaffAndPermissions · Branding · Menu · QRManagement · TableSessions · AIOrdering · Cart · Ordering · Billing(Pricing, Taxes, Discounts, Invoices) · Payments(Contracts, Gateways, Webhooks) · RestaurantOperations(OrderDashboard, Kitchen, Tables, RunningBills) · Customers · CRM · Loyalty · Feedback · MarketingAutomation · Analytics · Subscriptions · UsageMetering · Notifications · Audit`

Modules talk through services/events, not each other's models.

---

## 5. Working Method

Per module, always in this order:

```
Review spec → DB dependencies → API contract → Migration → Backend
→ Frontend → Tests → End-to-end check → Docs update → Owner review
```

- Inspect before editing. Minimal-change edits. No overwriting working code without a stated reason.
- Migration first, then dependent code. Small, testable increments.
- Realistic seed data via seeders (demo tenant **The Urban Plate**, BDT, `Asia/Dhaka`). No hardcoded demo data in logic.
- Tests required for: pricing/tax, order + payment state machines, idempotency, tenant isolation, QR/table sessions, entitlements, AI tool validation.

---

## 6. Context Maintenance

```
docs/
├── spec/                     # the two source documents (read-only reference)
├── PROJECT_STATE.md          # status, next tasks, blockers (≤ 1 page)
├── ROADMAP.md                # merged phases + milestones
├── DEVELOPMENT_PLAN.md       # how the build is executed
├── DECISIONS.md              # decision log
├── ARCHITECTURE.md  DATABASE.md  API.md   # created in Phase 0, grown per module
└── modules/<name>.md         # one spec per module
```

- **Session start:** read in the order at the top. Nothing else.
- **Session end:** update `PROJECT_STATE.md` (✅ done · 🔄 in progress · ⏭️ next 3 · ⚠️ blockers).
- **Module done:** update its spec, `API.md`, `DATABASE.md`; log non-obvious choices in `DECISIONS.md`.

---

## 7. Token Efficiency

- One module per session; locate code with grep/tree, not by reading everything.
- Targeted edits/diffs, not full-file rewrites. Don't paste large files back.
- Batch boilerplate (CRUD, resources, factories) per module.
- Show only failing test output.
- Ask questions in one batch.
- Summarize long threads into `PROJECT_STATE.md`, then start a fresh session.

---

## 8. Owner ↔ Claude Pipeline

**Owner:** supplies resources, makes business decisions, reviews each milestone.
**Claude:** everything else.

When blocked, Claude posts:

```
🧑 NEEDS FROM OWNER
- Item:
- Why (module blocked):
- Format:
- Workaround meanwhile (mock/sample):
```

Free defaults mean **no phase is blocked on paid accounts, domains, merchant approvals or a VPS.**

---

## 9. Definition of Done (per module)

- [ ] Migration, factory, seeder
- [ ] API contract in `API.md`; tables in `DATABASE.md`
- [ ] Policies + tenant scope; cross-tenant leak test passes
- [ ] Business-logic tests pass (success, failure, duplicate, delayed, invalid)
- [ ] Frontend wired and verified end-to-end
- [ ] Docs + `PROJECT_STATE.md` updated
- [ ] `NEEDS CREDENTIALS` items labelled; no secrets committed

---

## 10. Style (Claude → Owner)

Brief, structured, tables over paragraphs, plain language for unfamiliar domains. Lead with what was done and what is needed from the owner.
