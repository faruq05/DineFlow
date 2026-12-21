# AI Waiter: Architecture Plan (revised 2026-12-14 with owner decisions)

**Build status (2026-12-14).** Implemented = code is on `dev`. Tested = a test ran and passed. Real Gemini turns (`gemini-3.5-flash-lite`, free tier) run against the local menu tools; the full flow in the browser is still to be confirmed.

| Part | Implemented | Tested |
|---|---|---|
| Guest tokens and cart ownership (Phase 0) | yes | Pest, E2E (owner's machine) |
| `ai-service/` sidecar: config guard, signed requests, opaque signed envelope, Gemini and Groq providers (LangChain.js), 5 tools, `POST /internal/ai/turn` | yes | 25 unit tests pass; real Gemini calls with tool use |
| Laravel: signed internal tool routes, envelope, circuit breaker, `POST/GET t/{token}/assistant/messages`, usage tables, caps, owner usage endpoint | yes | Pest: full backend suite 118 passed on the owner's machine, including the 18 new `tests/Feature/Assistant` tests (the AI service is replaced by `Http::fake` there; no model is called) |
| Customer chat UI on the server (keyword engine removed), history, retry, dish cards, add button | yes | 5 + 1 unit tests pass; typecheck, lint, build pass; **no confirmed browser run against a real model** |
| nginx internal listener (port 8081), Compose profile `ai` | yes | Image builds; the AI service reaches Laravel on 8081 |
| Real model run: QR, message, menu tool, add to cart, cart; Bangla and Banglish; quota; timeout | partly | Real calls: English, Bangla, Banglish, menu search, dish cards, add-to-cart call (the cart write itself was faked). Still open: QR to cart in the browser, quota, timeout |
| Dashboard AI settings screen, usage panel UI, combos, specials, discounts, `bill_snapshot`, kitchen notes, Groq live run | no | |

> Update 2026-12-17: specials, discounts, combos, `bill_snapshot` and kitchen notes are now built. A combo is a dish with `combo_items` rather than separate `combos` tables, and a note is added on the guest's request without a separate yes (the owner asked for no Confirm steps).

Model IDs are configuration (`AI_GEMINI_MODEL`, `AI_GROQ_MODEL`, `AI_FREE_MODELS_*`). The defaults are candidates only: free-tier availability is not confirmed by the providers' public docs and must be checked in AI Studio and the Groq console.

Spec status when written: plan only. Branch `dev` (checked at `52bce96`). Spec: owner's "DineFlow AI" brief, plus the owner's **AI Waiter Architecture & Implementation Decisions** (8 decisions, 2026-12-14).
Rules this must keep: `CLAUDE.md` §6 (backend-only prices and totals, tenant from QR token, external services behind interfaces, no secrets in frontend).

**Superseded by the owner's decisions:** the earlier draft's mock provider, keyword fallback and "AI deferred" framing. There is **no Mock AI at any stage**. `CLAUDE.md` §1 and §3 must be updated to match at session end.

## 0. Owner decisions and where they land

| # | Decision | Plan section |
|---|---|---|
| 1 | AI goes ahead of SMS and real payments; keep integration points | §9 |
| 2 | Gemini primary (free tier in dev), Groq free as alternative; paid Gemini Flash-class for pilot after evaluation | §7 |
| 3 | Discounts apply **before** charges; each restaurant's charge rules are configurable; billing snapshot is immutable once finalised | §8 |
| 4 | Customers edit only their own cart lines; everyone sees the shared cart and bill; staff manage all. Enforced in the backend | §4 |
| 5 | Combos and today's specials are separate concepts | §3 |
| 6 | Unavailable customisation → offer a free-text kitchen note, saved only after customer confirms; never promise it | §5 |
| 7 | Strict allergen policy: recorded data only, empty means not recorded | §5 |
| 8 | English, Bangla and Banglish in v1; reply in the customer's language; dish names kept as written | §6 |

## 1. What exists today (checked on `dev`)

| Area | Today | Impact |
|---|---|---|
| Chat UI | `packages/ui/src/Assistant.tsx`, typed blocks (`text`, `items`, `summary`, `steps`, `options`, `form`, `custom`). | Good seam. |
| Assistant | `apps/customer/src/assistant/engine.ts`: keyword matcher in the browser. No backend route, no LLM, no memory, cannot touch the cart. | Replaced by the server path. The keyword engine and its mock brain are removed, not kept as fallback (no simulated AI). |
| Cart | One **shared cart per table** (`table_cart_lines`, with `diner_key` and `diner_name`). `GET/POST /t/{token}/cart`, `PATCH cart/{line}`. | **Gap found:** `TableCartController::update()` checks only the table and line id, not the owner. Any phone that holds the table token can change or delete any line. Decision 4 needs this fixed first (§4). |
| Options | `Menu\DishOptions`: option groups with `min`/`max`, `price_mode` (`add` or `base`), and `enabled` on group and choice. Guests see only enabled ones. `CartPricer` validates against them. | The AI uses only enabled choices. |
| Allergens | `menu_items.allergens` plus `settings.allergens` (common list until the restaurant saves its own). | Read-only facts for the AI; no completeness indicator yet. |
| Charges | Per-restaurant ordered list in `settings.charges`, each with `on: food` or `on: running`. `BillCalculator` applies them in order. VAT can be chosen to cover certain charges. | Matches decision 3's order once a discount step is added before it. |
| Order snapshot | `orders.charges` is stored at placement. | Partly meets "immutable snapshot". A finalised table snapshot at close is still needed (§8). |
| Table bill | `BillingService`: one bill per table session; pay once after everything is served; cash confirmed by staff, or test online. | The AI's bill view must read `BillingService::bill()`. |
| Menu gaps | No ingredients, spice level, portion note, combos, offers, specials, best-seller or chef-pick flags. | Needed for §3 and §5. |
| Tenancy | `TenantContext` from `ResolveTableFromToken`; `BelongsToTenant` fails closed. | Every AI query uses the same trait. |
| Providers | `SmsProvider`, `EmailProvider`, `PaymentGateway`, `FileStorageProvider`, `ProviderGuard`. | Same pattern for `AiProvider`. |

## 2. Stack and where LangChain runs

Approved stack: LangChain (orchestration, prompts, tool calling), Gemini API (primary), Groq API (alternative), PostgreSQL, backend tools. LangGraph is future work, not MVP.

**Decided (owner, 2026-12-14): option A, a Node.js sidecar using LangChain.js.** Option B (Laravel calling Gemini directly) is not used.

### 2.1 Service boundary

```
Guest phone ──HTTPS──▶ Laravel (t/{token}/assistant/messages, throttled, tenant from QR token)
                           │  1. stores guest message, builds context request
                           │  2. POST /internal/ai/turn  (HMAC-signed, §2.3)
                           ▼
                     ai service (Node.js, LangChain.js)
                           │  LLM call via AiProvider (Gemini / Groq)
                           │  tool call ──▶ POST /internal/ai/tools/{name}  (HMAC-signed)
                           ▼                      │
                     Laravel runs the tool        │  returns data or error only
                     (tenant + diner from token)  │
                           ▲──────────────────────┘
                           │  3. Node returns text + tool results + blocks
                           ▼
                     Laravel validates the reply, saves messages, returns to the phone
```

Responsibilities:
- **Laravel (single source of truth):** authentication, tenants, menu, options, allergens, cart and its ownership rules, orders, bill, payments, usage logs, caps and the rule that `add_to_cart` needs a direct order or confirmation. Laravel also validates the final reply before the guest sees it.
- **ai service (Node.js, TypeScript):** prompts, LangChain agent, model providers, tool schemas, language handling. It holds no business state beyond the request it is serving. It never opens a PostgreSQL connection and never copies Laravel logic such as pricing, billing or ownership.
- **Frontend:** talks only to Laravel. It never calls the ai service or a model.

### 2.2 Internal API contract

- `POST /internal/ai/turn` (Node calls Laravel for tools only; Laravel calls Node for turns). Body: conversation id, locale, last N turns, the guest's text, a cart snapshot id, the diner key and table token it is acting for. Response: text, blocks and tool results.
- `POST /internal/ai/tools/{name}` (Node → Laravel). Body: tool arguments. Laravel resolves tenant and diner from the signed envelope, never from arguments. Responses are JSON data or a typed error (`not_found`, `unavailable`, `not_allowed`, `invalid`). Tool errors are returned to the model as results, so it can report them honestly.
- Timeouts: Laravel → Node 20 s per turn; Node → Laravel 5 s per tool. Each tool call is one request. At most 5 tool rounds per turn.

### 2.3 Authentication between services

- A shared secret per environment (`AI_INTERNAL_SECRET`, 32+ random bytes) is set in `.env` / Docker secrets for both services. It never reaches the frontend or the image layers.
- Each internal request is signed with HMAC-SHA256 over method, path, timestamp and a SHA-256 of the body. Laravel and Node both reject signatures older than 60 seconds and keep a short replay cache of request ids. Comparison uses constant-time equality.
- The internal routes are not on the public `/api` group and are reachable only on the Docker network. Nginx must not proxy `/internal`.
- The tenant and diner come from a signed envelope created by Laravel for each turn: `{tenant_id, dining_table_id, guest_id, conversation_id, exp}` (`guest_id` is the server-issued guest from §4; the earlier `diner_key` no longer exists). As built, the envelope is one opaque string signed with a key only Laravel has (derived from `APP_KEY`), so the AI service cannot read or change it. Node passes the envelope back unchanged. Laravel rejects an envelope that has expired or whose conversation does not belong to it.

### 2.4 Provider switching without code change

- The ai service has one `AiProvider` interface with `GeminiProvider` and `GroqProvider` (and `OpenAiProvider` later). Providers are chosen by `AI_PROVIDER` and model names are env values read in one config module.
- Free-only in development: `AI_ALLOW_PAID=false` makes the service refuse paid model names. When the quota is used up, the service returns `unavailable` and does not switch provider on its own. Switching to Groq is a deliberate config change, which also keeps the free-quota story clear.
- Usage (tokens, estimated cost, status) is reported back to Laravel in each turn's response and stored in `assistant_usage`, so Laravel owns caps and billing data.

### 2.5 LangGraph later, without restructuring Laravel

- Laravel depends only on the turn and tool contracts above, never on LangChain internals. Node's agent is one module behind a `runTurn()` function. A later LangGraph graph replaces that module's internals; the contract stays.
- Keep tools as plain functions with typed schemas in `ai-service/src/tools/`, so they can become graph nodes unchanged.

### 2.6 Failure isolation (decision: AI failures never compromise operations)

- Restaurant operations (menu, cart, ordering, board, billing, payments) never call the ai service. The chat is the only path that does, so an outage cannot block ordering.
- The ai service is a separate container with its own health check. Laravel keeps a circuit breaker: after repeated failures or timeouts it stops calling for 60 s and the chat shows "assistant unavailable, ask staff or use the menu".
- Node crashes or quota errors do not corrupt cart state: cart changes happen only through Laravel tool calls, which commit or fail atomically.
- The ai service's container has no database credentials, so it cannot write to PostgreSQL at all.

### 2.7 Docker Compose

- New service `ai` in `docker/compose.yml` (dev) and `docker/prod/compose.yml` (pilot): built from `ai-service/` with a Node 22 image, non-root user, read-only filesystem, `expose` only (no published port), on the internal network with `app`.
- `app` gets `AI_INTERNAL_URL=http://ai:3000` and the shared secret. `ai` gets the provider keys (`GEMINI_API_KEY`, `GROQ_API_KEY`), `AI_PROVIDER`, `AI_INTERNAL_SECRET` and `LARAVEL_INTERNAL_URL=http://nginx` (or `app`). Keys are never in the Laravel image or the frontend bundle.
- Local keys go in `docker/.env` (gitignored), copied from `docker/.env.example` with empty values.
- The `queue` worker does not need the ai service.

Keep it light: one Node container, no new broker, no extra database, no new orchestration tool.

## 3. Database (all `tenant_id` NOT NULL + FK + index)

Menu knowledge (new columns on `menu_items`):
- `ingredients` text, `spice_level` tinyint 0–3, `portion_note` string, `prep_note` text, `is_bestseller` bool, `is_chef_pick` bool.

Combos (decision 5, independent of specials):
- `combos`: `public_id`, `name`, `description`, `price_minor`, `image_path`, `is_active`. Priced by the restaurant, not the sum of parts.
- `combo_items`: `combo_id`, `menu_item_id`, `qty`. Availability is checked for every member.
- Combo options follow the same `DishOptions` rules as dishes.

Today's specials (decision 5, date-based flag):
- `specials`: `public_id`, `target` (`item` or `combo`), `target_id`, `starts_on`, `ends_on` (dates in restaurant timezone), `is_active`. Applies only while the date is in range and the target is available.

Discounts (decision 3):
- `offers`: `public_id`, `title`, `kind` (`percent|fixed`), `value`, `applies_to` (`item|category|all`), `starts_at`, `ends_at`, `is_active`.
- `orders`: add `discount_minor` and `discount_lines` json, set once at placement, so the bill is reproducible.

Cart (decision 4):
- `table_cart_lines` keeps `diner_key` as the owner. No schema change. The rule moves into the controller and tests.

Billing snapshot (decision 3):
- `table_sessions`: add `bill_snapshot` json and `closed_at`, written once when the table is settled. Later edits to rates or menu prices do not change a closed bill.

AI (new):
- `assistant_conversations`: `public_id`, `tenant_id`, `dining_table_id`, `diner_key`, `locale`, `state` json (preferences, rejected item ids, pending suggestion, pending note, shown card ids), `last_active_at`. Expires after 3 h.
- `assistant_messages`: `conversation_id`, `tenant_id`, `role`, `content`, `blocks` json, `tool_calls` json, `created_at`. Kept 30 days. No phone numbers.
- `assistant_usage`: one row per model call: `tenant_id`, `provider`, `model`, `tokens_in`, `tokens_out`, `est_cost_micro`, `status` (`ok|quota|error`), `created_at`. Feeds caps and later plan allowances (owner's commercial-readiness section).

Restaurant AI config lives in `tenants.settings.assistant`: `enabled`, `name`, `greeting`, `persona`, `languages`, `promo_level`, `upsell`, `custom_instructions` (≤1000 chars), `daily_message_cap`.

## 4. Guest tokens: cart ownership and order security (approved 2026-12-14, do first)

Approved design. No OTP on every add.

- **Guest token.** On first table visit the browser calls `POST /t/{token}/guests` and gets a random 64-hex `guest_token`. The server stores only its SHA-256 in `table_guests`, tied to one table. The browser sends it as `X-Guest-Token` on cart and order calls. Tokens from another table or tenant return 401.
- **Ownership.** `table_cart_lines.guest_id` is the owner. Changing a line (`PATCH cart/{line}`, including qty 0) requires the owner's guest, else 403. Everyone sees the shared cart; `mine` marks their own lines.
- **OTP attaches to the guest.** A correct code sets `verified_phone` and `verified_at` on that guest. Ordering requires that the phone matches and the verification token is valid.
- **Orders come from the guest's own lines.** `cart_line_ids` is required. Every id must belong to this guest, else 409. The order's items come from those DB lines. The body's `lines` is ignored. Only the guest's own lines are deleted when the order is placed.
- **Staff** keep full control. No staff cart-edit route exists yet, so none is changed.
- **Legacy lines** (no `guest_id`, from before this change) cannot be edited and expire after 3 hours.

Tests: cross-guest edit and remove → 403 and unchanged; cross-table and cross-tenant tokens → 401; another guest's ids in an order → 409 and their lines kept; body items ignored; phone mismatch → 403; each has a positive owner test.

## 5. Tools and rules

The model can call only these server tools. Each runs inside the request's tenant and diner, and returns data or an error. The model never writes SQL and never computes totals.

| Tool | Does | Rule |
|---|---|---|
| `search_menu(query, filters)` | Searches this tenant's enabled, available dishes | ≤8 results |
| `get_dish_details(item_id)` | Ingredients, prep, spice, portion, enabled options, prices, availability | Missing fields return `null`; the model must say "not recorded" |
| `get_available_options(item_id)` | Enabled size and add-on groups and choices, with prices | Only these may be chosen |
| `get_restaurant_allergens(item_id?)` | Recorded allergens for a dish, or the restaurant list | Empty = not recorded, never "none" (decision 7) |
| `get_restaurant_charges()` | Charge names, rates and bases in order | For explanation only |
| `get_available_combos()` | Active, available combos with prices | Priced by backend |
| `get_todays_specials()` | Specials active today, in restaurant time | Date-checked server-side |
| `add_to_cart(item_id, qty, choices?)` | Adds a line for this diner | Allowed for a direct order or a confirmed suggestion only |
| `update_cart_line(line_id, qty?, choices?)` | Changes own line | Ownership check (§4) |
| `remove_cart_line(line_id)` | Removes own line | Ownership check (§4) |
| `propose_kitchen_note(line_id, text)` | Stores a pending note in conversation state | Not saved yet |
| `save_kitchen_note(...)` | Writes the note to the line | Only after the customer's confirmation (decision 6) |
| `get_table_cart()` | Shared cart with owner labels, from backend | Read-only for others' lines |
| `get_table_bill()` | `BillingService::bill()` output | Read-only; never estimated |

Display only (not model-authored):
- `show_items(ids[])` renders cards built by the server from the DB. The model supplies ids, never prices, photos or availability.

Recommend versus order: `add_to_cart` requires either a direct order in the latest message, or a yes to `pending_suggestion`. Otherwise it is rejected with "ask first".

Customisation not on the menu (decision 6): the AI checks `get_available_options`, says the option is not offered, offers a free-text note, waits for "yes", then calls `save_kitchen_note`. It never says the kitchen guarantees the request.

Allergen answers (decision 7): only recorded data. If empty or partial, the AI says so and points the guest to staff. No safety guarantee, and no cross-contamination promise unless the restaurant has recorded that explicitly. The dashboard shows how many dishes have no allergen data, and AI allergy answers carry the limitation.

## 6. Language (decision 8)

- Detect the guest's language from each message: English, Bangla, or Banglish (Latin-script Bangla).
- Reply in the same language. Keep dish names as the restaurant wrote them. Keep prices and totals in the tool's format, not the model's.
- Bangla strings for the app's own UI go through `tr()`. Model output is not translated by us.
- Structure: a `locale` per conversation and per-language prompt blocks, so more languages can be added later.
- Verifying Banglish needs real model runs (§10). Mock tests cannot prove it, and no mock is used.

## 7. AI Gateway and providers

```php
interface AiProvider {
    public function chat(AiRequest $r): AiResponse; // messages + tool schemas in; text and/or tool calls out
}
```

- Drivers: `GeminiProvider` (primary), `GroqProvider` (alternative), `OpenAiProvider` (later, commercial). They live in the Node ai service (§2.4), behind one `AiProvider` interface.
- Config: `AI_PROVIDER`, model names and keys read in one config module of the ai service, and in `config/ai.php` on Laravel for caps only. Keys stay on the backend services.
- **Free-only in development.** `AI_ALLOW_PAID=false` is enforced in code. Paid model names are refused unless that flag is true.
- **No silent fallback between providers.** If the free quota is used up, the gateway returns a clear "temporarily unavailable" response, and logs status `quota`. It does not switch to a paid model or another provider on its own.
- Commercial switch: change `AI_DRIVER`, model and `AI_ALLOW_PAID` by configuration. No business-logic change.
- Usage: every call logs provider, model, tokens, estimated cost and status (§3). Daily caps per restaurant and per table.

Free-tier caveat to check before real guest data goes through it: Gemini's and Groq's free-tier data-use terms (training use and retention). Until the owner accepts those terms, dev and pilot use only test menus and test guests.

## 8. Billing and discounts (decision 3)

Order of calculation, per table bill:

1. Food subtotal (from `CartPricer`, server prices).
2. Discounts (offers and specials) reduce the food subtotal. Discount lines are stored on the order.
3. Each configured charge in order, using its base (`food` = discounted food subtotal; `running` = subtotal plus earlier charges). Service charge and duty are typically on food; VAT on running. Each restaurant sets its own, so none of this is hardcoded.
4. Total = discounted subtotal plus all charges.

Work:
- Add the discount step before `BillCalculator::totals()`. Regression tests on today's totals (no offers) must stay unchanged.
- Discount tests: percent and fixed, item and category, dates, unavailable items, rounding with `Money`.
- On table close, write `bill_snapshot` once. After that, the bill reads the snapshot.

## 9. Frontend and phases

Frontend work in `apps/customer/src/assistant/`:
- Chat hook calls `POST /t/{token}/assistant/messages`. The reply's cart and bill come from the backend, applied at once, no wait for the 4-second poll.
- Blocks from the server: `text`, `cards`, `cart_summary`, `bill`, `options`, `actions`. Cards: photo, description, price, enabled options, allergen chips, availability, quantity, Customize, Add to cart.
- The keyword engine and `brain.tsx` are removed when the real path lands.
- When the AI is unavailable (quota, provider down, switched off), the chat says so clearly. The menu and cart still work without it.
- Text through `tr()`; Bangla added.
- Dashboard: AI settings, combos, specials, offers, allergen completeness, usage panel. Matches PR 8 design.

Phases (no mock stage; each phase runs on real Gemini free tier):

| Phase | Scope | Exit check |
|---|---|---|
| **0. Fix first (≈2 days)** | Cart ownership (§4) with tests; allergen completeness indicator | Cross-diner tests pass; existing suites green |
| **A. Sidecar, internal API and read-only assistant (≈2 wk)** | `ai-service/` (Node, LangChain.js) with `GeminiProvider`; signed internal routes and envelope (§2.3); Compose service (§2.7); read tools (§5); `POST assistant/messages`; circuit breaker; chat UI on server; keyword engine removed; usage logs and quota handling | Live test: menu questions, allergen limits, Banglish and English replies; ai service down → ordering still works; tenant isolation and signature tests |
| **B. Cart control (≈1.5 wk)** | Cart tools with ownership; confirm guard for suggestions; kitchen-note flow; shared cart view; undo of own last change | Live test: conversations 1 and 3 from the brief; failing-cart honesty test |
| **C. Offers, combos, specials, billing (≈1.5 wk)** | Combos, specials, offers; discount step before charges; `bill_snapshot` at close; bill tools | Conversation 2 works; billing regression tests; snapshot tests |
| **D. Groq, caps, pilot prep (≈1 wk)** | Groq driver as alternative; caps; dashboard AI settings; allergen warnings; hardening (injection, prompt leak, rate limits) | Driver switch by config only; caps enforced; pilot dry run |

Total about 5–6 weeks. Live LLM tests need the Gemini key, so they run locally or in a manual CI job, not on every push (§10).

## 10. Testing without mock AI

- Deterministic tests cover everything the model cannot change: tools, ownership, validation, pricing, discounts, billing snapshot, tenancy, rate and quota handling. These need no LLM.
- Conversation tests call the real free-tier model in a `live` test group, skipped unless `AI_LIVE_TESTS=1` and a key is set. They check tool choice, language, honesty and refusal behaviour, with tolerance for wording. They are run before each phase exit.
- CI on every push runs only the deterministic tests. A manual or nightly job runs `live` tests, and needs the key stored as a GitHub secret. That is an owner account decision (§11).

## 11. Decisions still needed from the owner

1. ~~Where LangChain runs~~ **Decided 2026-12-14: Node.js sidecar with LangChain.js (§2).**
2. **Live-test key in CI:** may a Gemini key be stored as a GitHub secret for a manual or nightly live-test job? (Needs your account.)
3. **Free-tier data terms:** accept Gemini and Groq free-tier data-use terms for test data only, until real guests use the pilot? Or pay for a tier with stronger terms earlier?
4. **Charge base confirmation:** do the pilot restaurants' charge rules (service on food, duty on food, VAT on running) stay as configured, with discounts reducing the food base?
5. **Allergen gate:** should AI allergy answers be switched off for a restaurant until its allergen data is complete, or only warn? (Plan assumes warn, as decision 7 says "encouraged".)

## 12. Risks

- **Prices or totals in model text:** totals come only from the tool; text is checked for amounts that are not in tool output.
- **Cart honesty:** "added" is said only after a successful tool result. A failed tool is reported as failed.
- **Cross-diner edits:** closed by §4 before any AI code.
- **Quota exhaustion mid-service:** the chat says it is unavailable; ordering by hand and the menu keep working.
- **Prompt injection** from guests or restaurant text: tools can do no more than a diner can do by hand, and prices never come from the model.
- **Privacy:** no phone numbers or names in prompts; message logs kept 30 days; free-tier data terms checked first (§7).
- **Latency:** 2–6 s per reply on free and cheap models; typing indicator; streaming later.
