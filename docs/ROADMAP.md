# DineFlow — Merged Roadmap

Merges the Product Spec roadmap and the Resources-doc sequence. Takeaway/delivery removed. Effort: **S** ≈ days · **M** ≈ 1–2 weeks · **L** ≈ 2–4 weeks (indicative only; payment approvals, legal and testing can extend it).

## Current scope (Omor, 2026-12-23)

This section wins over the phase table below, which is the original plan.

- **Removed:** the WordPress plugin, Bangla versions of the legal pages, and the other low-priority leftovers.
- **Deferred, future development (do not build now):** embeds, loyalty, CRM, custom roles, multi-branch, database-level tenant isolation (Postgres RLS), and similar medium-priority features.
- **Before real-life testing:** sign-in expiry, Content-Security-Policy, dashboard design, Bangla on restaurant screens, lawyer review of the English legal drafts (`docs/LEGAL_REVIEW.md`, done by the owner).
- **Waiting on the owner:** server and domains, SMS provider, SSLCommerz sandbox, AI provider key for live checks, pilot restaurants.

## Milestones

| Milestone | After phase | What you can demo |
|---|---|---|
| **M1 — Dine-in MVP** | P4 | Scan table QR → browse menu → order (pay at restaurant) → kitchen screen → running bill → close table |
| **M2 — Pay + AI** | P6 | Mock/sandbox online payment, AI assistant sharing the cart |
| **M3 — Sellable SaaS** | P8 | Embed/hosted page, plans, entitlements, super-admin |
| **M4 — Pilot-ready** | P10 | Growth tools, hardening, real providers, pilot restaurants |

---

## Phases

| Phase | Scope | Effort | Owner input |
|---|---|---|---|
| **P0 Foundation** | Repo + Docker (Postgres, Redis, Mailpit), Laravel + React monorepo, CI, `.env.example` + config validation, tenancy trait + leak-test harness, design tokens + theme config, i18n (EN/BN) scaffold, seed *The Urban Plate*, docs skeleton | M | Docker + repo ready |
| **P1 Tenancy & setup** | Auth (Sanctum), tenant onboarding, branches, staff + custom roles/permissions, restaurant settings (currency, timezone, locale), tenant/slug resolver, audit log, Filament super-admin basics | M | — |
| **P2 Menu & tables** | Categories, items, variants, modifiers, bundles/conditional rules, allergens/dietary, availability, images (local storage), tables, **secure QR tokens**, public menu with theme rendering | L | — |
| **P3 Cart, pricing, order** | Cart, **pricing & tax engine** (VAT/SD/SC configurable, inclusive/exclusive, rounding), invoice snapshots, table sessions, guest checkout + OTP (mock SMS), idempotent order creation, pay-at-restaurant | L | OTP policy; BD tax rules to configure |
| **P4 Restaurant ops** | Live order dashboard, kitchen display, accept/reject/cancel, cash recording, running bills, session close, customer on-screen order tracking, receipts/kitchen tickets, realtime | L | Review M1 |
| **P5 Payments** | Gateway contract, mock gateway (success/fail/timeout/duplicate), per-tenant encrypted gateway settings, webhooks + verification, order-expiry policy, refunds with audit, SSLCommerz sandbox adapter | M | SSLCommerz sandbox account |
| **P6 AI assistant** | `AIProvider` interface, OpenRouter + Ollama adapters, tenant-scoped menu tools, shared cart actions, usage logging + limits, graceful fallback, abuse/prompt-injection tests | M | Free OpenRouter key |
| **P7 Delivery surfaces** | Hosted branded page, iframe embed loader (origin allowlist, validated `postMessage`), React SDK, domain verification groundwork | M | Domain (optional) |
| **P8 SaaS monetization** | Plans + entitlements as data, usage metering, simulated subscription lifecycle, full super-admin, white-label controls | M | BDT pricing decision |
| **P9 Growth tools** | CRM + segments, loyalty ledger, coupons, referrals, feedback/reviews, consent system, automation engine, mock WhatsApp, Mailpit email | L | Loyalty rules |
| **P10 Hardening & pilot** | Load + security tests, monitoring (Sentry), backups + **restore drill**, real SMS + payment providers, production config guard, legal docs, pilot with a few restaurants | L | Hosting, providers, legal review |

---

## Dependency order

```
P0 → P1 → P2 → P3 → P4 ══► M1
                 ↘
          P5 (needs P3) → P6 (needs P2/P3) ══► M2
          P7 (needs P3)   P8 (needs P1)      ══► M3
          P9 (needs P3/P4) → P10             ══► M4
```

P5–P8 can be reordered by business priority once M1 is reached.

## Explicitly deferred past M1
Loyalty, marketing automation, WhatsApp, white-label, custom domains, subscription billing, advanced analytics, split bills/table transfers, multi-currency UI beyond BDT.
