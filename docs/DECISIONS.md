# DineFlow — Decision Log

Format: ID · date · decision · reason. Change a decision by adding a new entry, not by editing an old one.

| ID | Date | Decision | Reason |
|---|---|---|---|
| D-001 | 2026-12-10 | Dine-in only; no takeaway, pickup or delivery | Spec exclusion; removes address/rider/fee complexity |
| D-002 | 2026-12-10 | One central multi-tenant platform, shared DB | Cheaper and simpler than per-restaurant deployments; dedicated hosting only for enterprise |
| D-003 | 2026-12-10 | Tenant key is `tenant_id` (+ `branch_id`); supersedes earlier `restaurant_id` | Matches Product Spec; supports multi-branch |
| D-004 | 2026-12-10 | Each restaurant uses its own payment merchant account; DineFlow does not hold funds | Avoids payouts, settlement and licensing risk; adapter design allows a collect-model later |
| D-005 | 2026-12-10 | Pay-at-restaurant is the default; online gateways are per-tenant opt-in | Restaurants without gateways can still launch |
| D-006 | 2026-12-10 | First real gateway: SSLCommerz | One integration covers bKash, Nagad, Rocket and cards in Bangladesh (verify at onboarding) |
| D-007 | 2026-12-10 | Build an MVP vertical slice first (P0–P4 = M1); defer growth, white-label, WordPress, billing | Earlier demo, less risk |
| D-008 | 2026-12-10 | Product Spec overrides Resources doc on conflict | Spec is the final architecture baseline |
| D-009 | 2026-12-10 | Customer sessions use tokens, not third-party cookies | iframe embeds break on cookie-restricted browsers |
| D-010 | 2026-12-10 | One React monorepo: customer app, dashboard (incl. kitchen route), shared packages; Filament for platform admin | Limits number of front-ends |
| D-011 | 2026-12-10 | Free-first dev: mock payment/SMS/WhatsApp, Mailpit, local storage, OpenRouter free / Ollama | No paid dependency to start |
| D-012 | 2026-12-10 | Real build runs in Claude Code on the owner's machine; chat used for planning and review | Chat sandbox can't reliably install Laravel dependencies |
| D-013 | 2026-12-12 | Theming = tenant theme JSON → CSS variables (`--df-*`) → Tailwind v4 `@theme inline`; components never use raw colors | Restyle per restaurant with no code change; platform brand stays the default theme |
| D-014 | 2026-12-12 | Theme JSON gains secondary color, light/dark mode, fonts and glass strength; one global customization panel edits it; one shared draggable glass `Assistant` in `packages/ui` takes an injected mock `respond` (future `AIProvider`); border width and glass blur/opacity are tokens | Matches the owner's visual direction; keeps AI optional and non-authoritative |

## Pending decisions

| Topic | Needed before |
|---|---|
| OTP policy (always required vs restaurant-configurable for pay-at-restaurant) | P3 |
| Order expiry / pending-payment defaults | P5 |
| Postgres RLS on financial tables | P5 |
| BDT subscription pricing | P8 |
| Data retention / deletion policy | P9 |
| SMS provider (Bangladesh) | P10 |
