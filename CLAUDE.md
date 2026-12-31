# DineFlow — Living Context

QR dine-in ordering SaaS. Laravel API + React (Vite/TS/Tailwind) monorepo. Multi-tenant, shared DB.
Full rules: `docs/RULES.md` · flows: `docs/FUNCTIONAL_FLOWS.md` · decisions: `docs/DECISIONS.md`.
Read this file at session start; open other docs only for the current task. Update sections 2–5 in place at session end.

## 1. Current plan (simplified MVP, ~8 wks)
- Scope: one branch per restaurant, roles `owner|waiter|kitchen`, polling (no Reverb), minimal admin.
- In MVP (Omor, 2026-12-13): dish sizes, add-ons and allergens, set up and switched on or off by each restaurant (`Menu\DishOptions`, `settings.allergens`).
- AI waiter (Omor, 2026-12-14): real model only, no mock. Node sidecar `ai-service/` (LangChain.js, Gemini primary, Groq alternative) calls signed Laravel tool routes; see `docs/AI_WAITER_PLAN.md` for what is built and tested. Free tiers only in development (`AI_ALLOW_PAID=false`).
- Deferred: embeds, loyalty, CRM, WhatsApp, plans/metering, WP plugin, Postgres RLS, custom roles, multi-branch.
- **S1 (wk 1–2)** scaffold ✅, Docker ✅, auth + signup ✅, menu + images ✅, tables + QR ✅, seed ✅, mock guard ✅, frontend shell ✅ (Omor, PR #2), wired to API ✅.
- **S2 (wk 3–4)** ✅ QR menu, cart, mock OTP, pay-at-restaurant order, live board + tracking (polling), restaurant settings + theme.
- **S3 (wk 5–6)** running bill, cash, close table, receipt, EN/BN, tax/service-charge settings.
- **S4 (wk 7–8)** pilot 3 restaurants, real SMS, backups, VPS. Then SSLCommerz → subscriptions → AI.

## Git workflow (Omor's standing rules, 2026-12-13)
- Work and commit on `dev` (the source of truth for new work); feature branches only for major or risky changes. Keep localhost on the latest `dev`.
- Release with one PR `dev` → `main`; merge it without asking once every required CI check passes and there are no conflicts, then confirm on GitHub and keep the branches in step. Never merge on red, never disable scanners, never drop newer work to solve a conflict.
- Run backend, frontend and E2E tests before pushing. Don't ask about routine git or CI choices; ask only when something is critical, irreversible, security-sensitive, costs money or needs Omor's own accounts. Report completed work and blockers.

## 2. Done
- Repo `E:\projects\DineFlow`, branch `claude/stage1-scaffold` (pushed). Docs in `docs/`.
- Docker dev env verified: Postgres 17 (host **5434**), Redis, Mailpit (8025), Nginx (8000 → `/up`), app + queue. Migrations on Postgres.
- Tenancy: `tenants` (ulid `public_id`), `users.tenant_id` (null = platform admin) + `role` (not mass-assignable; set explicitly). `App\Support\Tenancy\{TenantContext, BelongsToTenant}` fails closed.
- Auth: `POST /api/v1/auth/signup` (tenant + owner, token), `login`, `logout`, `GET me`. Sanctum tokens. Throttled.
- Dashboard (`/api/v1/dashboard`, `SetTenantFromUser`): `restaurant`; `role:owner` gate for writes.
- Menu: categories + items CRUD, price in minor units (`price_minor`), image upload (jpg/png/webp ≤2MB) via `FileStorageProvider` → `LocalFileStorage` (`public` disk, `storage:link` done).
- Tables + QR: `dining_tables`; `QrTokenService` issues 32-byte token (64 hex), stores SHA-256 only, rotate = old dies, revoke. Public `GET /api/v1/t/{token}` → table + restaurant name only (404 if unknown/revoked/inactive).
- `ProviderGuard`: mock drivers refused when `APP_ENV=production` (boot check).
- Seeder `UrbanPlateSeeder` (idempotent): tenant BDT/Asia/Dhaka, 31 items with photos, 12 tables, 6 staff (@urbanplate.test). Passwords written to `C:\Users\User\urbanplate-seed-output.txt` (local only, not in repo).
- Tests: **27 passing on PostgreSQL** (`dineflow_test`): money, tenant isolation, auth (incl. cross-tenant dashboard), menu (incl. cross-tenant + waiter 403 + image), QR (token storage, rotate/revoke, cross-tenant), seeder + mock guard.

- **S2:** diner API `/api/v1/t/{token}/{menu,quote,otp,otp/verify,orders}` (tracking needs `X-Track-Token`); staff `dashboard/{orders,orders/{id}/status,settings}`. `OrderPlacer` locks the tenant row (numbers from #1001, idempotent). Money rules in `BillCalculator` (tax on subtotal + service charge). Dishes have `public_id`, `emoji`, `tags`, `options`.
- Frontend: apps call `/api` through the Vite proxy; `/` without a table token only asks the guest to scan the QR (no demo menu, no public menu page: owner, 2026-12-14); dashboard needs staff sign-in.
- Tests: **34 backend** (PostgreSQL), **30 frontend**.
- **Stitch design (2026-12-13, branch `claude/project-thread-o2i5cg`):** all diner and staff screens built from the owner's 24-screen export. New: shared table cart, service requests (call server / bill), counter settle + refunds, **test** online payment (`PaymentGateway`), staff orders, daily report, activity log, staff accounts, supplementary duty. Stock and expenses have API and tables but no screen (not in the feature list). Routes in `backend/routes/api.php`.
- Tests now: **42 backend**, **28 frontend**.
- **Visual upgrade (2026-12-13, same branch):** photo-led guest app with real phone/tablet/desktop layouts; staff dashboard with sidebar, `/overview` page and data panels (shared pieces in `apps/dashboard/src/kit.tsx`). Photos in `frontend/public/photos` and `backend/database/seeders/photos` (`CREDITS.md`). Seeder now loads 31 dishes, 12 tables, 6 staff and (outside production) 2 weeks of demo orders (`DemoActivitySeeder`). Vite proxies `/api` and `/storage`. Photo overlays: `df-scrim`, `df-scrim-low` (short cards), `df-scrim-side`.

- **Stage 1 gaps closed (2026-12-13):** platform admin list (`dineflow:make-admin`), `packages/api-client`, `packages/i18n` (EN/BN in both apps). Tests: **45 backend**, **33 frontend**.

- **Pilot setup (2026-12-13):** production images in `docker/prod/` (rehearsed locally), `docker/backup.sh` + `restore-drill.sh` (drill passed), `PAYMENT_DRIVER=none` for pay-at-restaurant only. Steps: `docs/DEPLOY.md`.

- **Password reset, VAT field (2026-12-14):** reset link by email (`EmailProvider`, Mailpit locally, `DASHBOARD_URL`); VAT has its own % field (still one line in `settings.charges`); SMS daily caps, real adapter steps in `docs/SMS.md`.

- **Paying (2026-12-14):** guests pay after serving, once, for the whole table (cash by asking staff, or test online); order history on the tracking screen. The one-time code stays (Omor's card choice), and so does staff "Accept".
- **Coupons and follow-up (2026-12-14, Omor moved these ahead of MVP):** `Modules/Marketing`; single-use coupons, consented email follow-up (off until the owner switches it on), `scheduler` service. SMS/WhatsApp wait for a provider.
- **Order board and after the meal (2026-12-14):** one board (Submitted, Accepted, Preparing, Ready, Served) with drag to the next step and a details panel; the counter cannot settle until everything is served; cash confirmation, one review per order (`order_reviews`) and thank-you screens.

- **AI Waiter control center (2026-12-14, Phase 2, on `dev`):** memory, summaries and references; model only proposes cart changes (guest confirms); reply checks; typo/Banglish search; owner "AI Waiter" page (behaviour, instructions, versions, playground, chats, usage); 30-day purge; dashboard keyword mock removed. Laravel is the source of truth for all of it (`Modules/Assistant`); the prompt is `ai-service/src/prompt`. Tests: 142 backend, 30 ai-service, 4 Playwright.
- **AI waiter behaviour, speed, streaming (2026-12-15, on `dev`):** adding never shows a Confirm button (Omor): it is added at once unless the message is a question or a no (`OrderIntent::isHeld`), then nothing happens; removing and reducing are instant too, when the words ask for it (`isRemoval`). Replies are plain text (links and dish codes stripped). Cards for every dish a reply names. Matching dishes are sent with the message. `ReplyGuard` checks each sentence against menu data. Replies stream (Node NDJSON → Laravel SSE → React, with Stop). Optional Groq fallback and stronger model (`AI_FALLBACK_PROVIDER`, `AI_STRONG_MODEL`). Tests: 191 backend, 38 ai-service, 4 Playwright.
- **Floating AI chef (2026-12-15):** icon on every guest screen, welcome opens once per dining session, minimise keeps the chat; one chat per tab (`X-Chat-Session`), ended when the bill is paid (`assistant/session.ts`).

- **Offers and dish details (2026-12-15, Omor):** owner "Offers" page (today's special, % off with start and end) lowers the charged price, worked out only in `Menu\Offers` (menu, cart, order agree; add-ons never discounted). Dish ingredients, spice, diet, recommend; popular only from real sales (top 3, 30+ orders in 30 days, owner can override); AI settings announcements and policies. `ReplyGuard` allows these claims only when the data says so. Tests: 213 backend, 38 ai-service, 5 Playwright.

- **Combos, kitchen notes, fixed bill, allergen warning (2026-12-17, Omor):** a combo is a dish with `combo_items` and its own price (`Menu\Combos`; sold out when any part is; allergens of its parts). The AI writes requests no option covers as cart line notes and says the kitchen cannot promise them. Settling writes `table_sessions.bill_snapshot`, which closed bills read. Dishes with no allergen data are flagged to the owner and the guest. Tests: 238 backend, 38 ai-service, 5 Playwright.

- **Platform Admin, first slice (2026-12-17, Omor):** separate app `frontend/apps/platform` (port 5175, own `platform` token, 12 h) for DineFlow staff: overview, restaurant list with compare, per-restaurant monitoring, add/edit/suspend/activate, activity log (`Modules/Platform`, `platform_audit_logs`, `tenants.status`). Subscriptions, SMS/WhatsApp usage and system health are shown as "not set up yet", never as numbers. Next, in Omor's order: AI management and messaging (credentials encrypted in the DB, key in `.env`, shown masked), subscriptions, monitoring. The old platform list inside the restaurant dashboard is gone.

- **Platform finance (2026-12-17, Omor):** design and rules in `docs/PLATFORM_FINANCE.md`. Done: staff roles and permissions (`platform_roles`, `platform.can:` middleware, Super admin built in), appearance panel, plans, subscriptions, invoices, payments, refunds, daily `dineflow:billing-cycle`, finance cards on the platform overview (`Modules/PlatformFinance`). Phase 4 done: finance categories, expenses (incurred vs paid, private attachments, recurring via `dineflow:recurring-expenses`), other income, accounts, transfers, revenue summary. Stage 8 done: owner "Help and subscription" (tickets, subscription requests) and platform "Support center" with a bell (`Modules/Support`, `docs/SUPPORT_REQUESTS.md`); a request never changes a plan: approve issues an invoice, paying it confirms, staff then Process. Next: profit and loss, shareholders and commissions, usage and settings. Net profit stays not set up until the P&L phase. Backend packages cannot be installed in the cloud session, so backend tests run in CI.

- **Platform finance, Phases 5 to 7 (2026-12-21, Omor):** profit and loss with drill-down to records (`Recognition`, earned only for served days); shareholders, share ledger, investments, distributions and commissions (`Ownership`, `Http/{Equity,Distribution,Commission}Controller`); settings, encrypted credentials (`PLATFORM_CREDENTIALS_KEY`), usage and costs, online invoice payment through a gateway interface (mock now, SSLCommerz stub). Test payments are flagged and kept out of cash. Notes in `docs/PLATFORM_FINANCE.md`. Platform app restyled denser (kit + `index.css`).
- **AI model registry (2026-12-22):** platform "AI management" page (`ai.manage`): models with kind (gemini, groq, openai, compatible/self-hosted), base URL, role, order, time limit, test button, provider keys, instructions for every restaurant, a global off switch and 30-day usage. Empty registry = the AI service's env. A self-hosted primary needs an API fallback; paid models stay blocked unless `AI_ALLOW_PAID`. Laravel sends the route with each signed call (`Support/Ai/AiOverrides`). Production compose does not run the AI service yet.
- **Messaging adapters (2026-12-22):** generic HTTP SMS gateway (also the guest code, `SMS_DRIVER=gateway`), WhatsApp Cloud API with signed delivery webhook, SMTP email; all switch on from the platform's credential slots, mocks until then. Steps in `docs/SMS.md`.
- **Pilot readiness (2026-12-22):** SSLCommerz behind `PaymentGateway` (owner saves their own store in dashboard Settings > Payments, `PAYMENT_DRIVER=sslcommerz`; never paid from a redirect; IPN signed) and for DineFlow invoices (platform slots). Not yet run against a real sandbox store; refunds are done in SSLCommerz's panel. Production compose now serves the platform app and optional AI service; `docker/prod/first-boot.sh`; checklist in `docs/DEPLOY.md`. Monitoring shows response times, server errors and AI reply time.
- **Per-dish kitchen status (2026-12-22):** each dish moves Pending → Preparing → Ready → Served, a unit group at a time (`order_items.{preparing,ready,served}_qty`, cumulative; `Ordering\ItemProgress`). Staff move a dish or part of it with `PATCH /dashboard/orders/{order}/items/{item}`; the order status is worked out from its dishes; moving the whole order moves every dish. Guests see each dish on tracking. The bill is unchanged. API in `docs/API.md`. Tests: 25 ordering and billing tests cover partial moves, refusals, cross-tenant, roles and the settle rule.
- **AI intent and reply quality (2026-12-22):** all 169 Banglish cases pass with no known gaps (mixed requests are checked part by part; each dish follows its own part). The offers/popularity fallback lines answer only a guest who asked; a spice question about a named dish goes to the model; a bare dish name after "how hot?" is not added; leftover list markers are stripped. Not measured on a live model.
- **Dashboard charts:** orders-by-status chart on the restaurant overview and colour-coded status bars on the platform restaurant page.
- **Brain thread list (2026-12-23):** demo dishes have ingredients, spice and diet. Owners can enter Bangla descriptions, category names, tagline, announcements and policies. Platform ranking has comparison bars. PIN sessions end with the device, the PIN or after 16 h, and the 5-try lock stays until a new PIN. PHP packages updated (audits clean). Draft legal pages in `frontend/public/legal` (English, for a lawyer). HSTS in production. Fallback AI model gets the key rules again; a spice or ingredient question about a dish without that data is answered by the server (`Assistant\DishQuestion`). Local load test in `docs/DEPLOY.md`.

- **Public website (2026-12-31, Omor):** `frontend/apps/website`, port 5176, English only, from Omor's Stitch export. Every page is prerendered at build (`scripts/prerender.mjs`); no inline scripts (CSP). Text states only what the product does today, so change it when a feature changes (`src/faq.ts`, `src/pages`). Plans, public contact details and portal addresses come from `GET /api/v1/site`; the forms save to `website_inquiries` (`Modules/Website`), read in platform Support > Website messages. Demos are labelled and send nothing. Never name a CSS utility `h-1`/`h-2` (Tailwind heights).

## 3. Left
- [ ] Website: real plans, public contact details, company name and address in the legal pages (lawyer), domain (`SITE_DOMAIN`)
- [ ] Stage 4 needs the owner: server, two domains, SMS provider, pilot restaurants
- [x] Emailed receipts (2026-12-22): guest enters an email on the paid tracking screen; `POST /t/{token}/orders/{order}/receipt`, plain text via `EmailProvider`, address not stored (`Billing\Receipt`)
- [ ] Legal pages: fill the marked parts, have a lawyer review, add Bangla
- [x] Sign-ins expire after 30 days (PIN 16 h, platform 12 h); production sends a Content-Security-Policy (2026-12-23)
- [ ] SMS seller and SSLCommerz sandbox credentials from Omor, then one real test of each (adapters are built)
- Charges are set up per restaurant (`settings.charges`, `BillCalculator`); never hardcode VAT, duty or service charge.
- [x] Staff PIN sign-in (2026-12-22): owner enrols a device with a one-time code (`staff_devices`) and sets a 4-6 digit PIN per waiter/kitchen user; on the device they pick their name and type the PIN (`Auth\Http\PinController`, Settings > Staff, `PinLogin.tsx`). Five wrong PINs lock that user until the owner sets a new PIN. Owners never use a PIN.
- [x] Server messages: the customer and dashboard api wrappers pass error text through `tr()`, so messages with a Bangla entry show in Bangla; add an entry to `bn.ts` when a new message is written.
- [x] Per-item kitchen status: built 2026-12-22 (see section 2)
- CI, Pint, Larastan and ESLint are in (`.github/workflows/ci.yml`); run them before pushing. Docs: `docs/{ARCHITECTURE,DATABASE,API}.md`.
- [x] Phone testing on the LAN (2026-12-22): `DineFlow-Start.bat` finds the PC address, sets `LAN_HOST`; QR links use it while `CUSTOMER_APP_URL` is localhost (`Support/Config/CustomerUrl`). Steps: `docs/PHONE_TESTING.md`

- [ ] AI reply quality (Omor's chat, 2026-12-17), to fix later:
  - Groq (`gpt-oss-20b`, the fallback) ignores prompt rules (bullet lists); its reply then went into history and Gemini copied the style. List replies are now tidied in `ReplyBuilder`, but Groq stays weak.
  - Partial data answers are blunt ("Kacchi Biryani has a spicy tag"): the prompt rule did not take effect with Gemini.
  - Demo dishes mostly lack spice level, ingredients and dietary data, which limits answers.
  - Groq streaming shows 0 tokens in Usage.
- [ ] AI replies: usually 2 to 8 s on the free tier, sometimes 15 s (targets were 2 to 5 s); Groq reports no token counts when streaming

## 4. Errors faced (open)
- Host port 5432 is used by native Windows PostgreSQL (14, 19). Docker Postgres is on 5434 (5433 is a native service too). Don't stop those services without asking.
- Host-side tools use `127.0.0.1` (`backend/.env`); containers get `postgres`/`redis`/`mailpit` from compose `environment:`.

## 5. Errors solved
- Mock SMS → 500: bind-mounted `laravel.log` is root-owned, php-fpm is `www-data` → `LOG_CHANNEL=stderr` in compose.
- Unnamed `throttle:x,y` routes share one counter per IP → give each a prefix (`throttle:20,1,otp`).
- `python -` / a stuck Docker Desktop hung a command; use `docker desktop start`, never leave `python -` waiting on stdin.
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
- **AI waiter "not available"** (2026-12-14), three causes in turn: migration not run on the dev DB; nginx still on its old config (after changing `docker/nginx/default.conf`: `docker compose -f docker/compose.yml restart nginx`); Gemini 400 on tool schemas (no `.positive()` or `z.record` in tool inputs). The real reason is in `logs ai`.
- A stuck `docker compose build` ran >30 min; killed, rebuilt with `--progress=plain` (done in <1 min).

- AI turns timing out: free-tier calls sometimes stall 15 s; `agent.ts` abandons a silent call after 4 s when a fallback exists, else 7 s (`AI_CALL_TIMEOUT_MS`), and hands over or retries once. After editing `ai-service/`, rebuild: `docker compose -f docker/compose.yml --profile ai up -d --build ai`.

## Dev env (Docker, Windows + Docker Desktop + WSL 2)
Secrets: `docker/.env` (`DB_PASSWORD`) and `backend/.env` (gitignored); copy from `docker/.env.example`.
```
docker compose -f docker/compose.yml up -d
docker compose -f docker/compose.yml run --rm app composer install   # first run / after composer.json change
docker compose -f docker/compose.yml exec app php artisan migrate
docker compose -f docker/compose.yml exec app php artisan db:seed --class=UrbanPlateSeeder
docker compose -f docker/compose.yml exec app php vendor/bin/pest    # PostgreSQL dineflow_test
```
URLs: API `http://localhost:8000/api/v1` · Mailpit `http://localhost:8025` · Postgres `127.0.0.1:5434`, Redis `6379`.
Vendor is in named volume `backend_vendor`. `down -v` deletes pgdata: owner approval only.

## 6. Do's / Don'ts
**Do**
- Owner's design mockups show the **style only**: apply it to real features, design any missing page to match, and don't report differences between mockup and product.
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
**PR #8's design is the main frontend** (Omor, 2026-12-13): every new screen matches it until Omor changes it.
Wrap new screen text in `tr()` from `@dineflow/i18n` and add the Bangla to `packages/i18n/src/bn.ts`.
`frontend/` pnpm workspace (Node 22+; pnpm 12 works). Both apps use the real API; `packages/mocks` holds types, the demo menu and `formatMoney`.
Design system (2026-12-12 redesign): all looks come from theme tokens in `packages/theme`; `AppearancePanel` edits them;
glass `Assistant` in `packages/ui` takes a `respond` provider; the customer app wires it to the server's AI waiter (`apps/customer/src/assistant/live.tsx`). The old keyword mock is gone.
```
cd frontend && pnpm install --frozen-lockfile
pnpm dev:customer    # http://localhost:5173  (/t/{token} = real menu and ordering)
pnpm dev:dashboard   # http://localhost:5174
pnpm dev:website     # http://localhost:5176
pnpm typecheck && pnpm test && pnpm build
```
