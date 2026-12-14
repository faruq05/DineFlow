# AI Waiter: Architecture Plan (revised 2026-12-14, nothing built yet)

Status: **for owner approval**. Branch `dev`. Spec: owner's "DineFlow AI" brief (16 sections).
Rule it must not break: `CLAUDE.md` §6 (backend-only prices, tenant from QR token, mock guard, external services behind interfaces).
Revised after re-checking `dev` at `df94df9`. Changes since the first draft are marked **(new)** where they affect the design.

## 1. What exists today

| Area | Today | Impact |
|---|---|---|
| Chat UI | `packages/ui/src/Assistant.tsx` (glass panel). Contract: `respond(prompt) => AssistantReply` with typed blocks (`text`, `items`, `summary`, `steps`, `options`, `form`, `custom`). | Good seam. A real brain plugs in behind the same shape. |
| Brain | `apps/customer/src/assistant/engine.ts` (keyword matcher, **runs in the browser**). Still the only assistant: no backend route, no AI, no memory, cannot touch the cart. | Replace with a server call. Keep as offline fallback. |
| Cards | `assistant/cards.tsx`: `ItemsCard`, `CartCard`, `FiltersCard`, `ActionsCard`. Price and availability come from the loaded menu. | Reuse and extend. |
| Cart | Server-side, one **shared cart per table** (`table_cart_lines`, keyed by table + `X-Diner-Key`). `GET/POST /t/{token}/cart`, `PATCH cart/{line}`. **PATCH takes only `qty`** (no choice or note edits yet). Client polls every 4 s. | AI tools must reuse the same code path. Choice/note edits need a small API extension (§4). |
| Options | **(new)** `Menu\DishOptions`: each dish has option groups with `min`/`max` picks, `price_mode` (`add` for add-ons, `base` for sizes that replace the price), and `enabled` switches on the group and on each choice. Guests only see what is enabled (`DishOptions::available`). `CartPricer` validates against it. | The AI must use only enabled choices. "Less sweet" works only if the restaurant configured that option. |
| Allergens | **(new)** `menu_items.allergens` plus a per-restaurant list in `settings.allergens` (common list until saved). `PublicMenu` already returns the names. | Usable by `get_item` now. An empty list means "not recorded", never "none". |
| Pricing and bill | `CartPricer` (DB prices, options, availability, tenant-scoped). **(new)** Charges are a per-restaurant list in `settings.charges` (`BillCalculator`, `Tenant::charges()`), each with `on: food|running`. VAT has its own % field. | Reused as-is. No discount logic exists yet. |
| Table bill | **(new)** `BillingService`: one bill per table session. Guests pay once for the whole table after everything is served. Cash confirmed by staff, or test online payment. Reviews after the order (`order_reviews`). | The AI's "show my bill" must read `BillingService::bill()`, not recompute. |
| Menu data gaps | Still missing: ingredients, spice level, portion, combos, offers, specials, best-seller and chef-pick flags. | Needed for "what's inside" and recommendations. |
| Tenancy | `TenantContext` set by `ResolveTableFromToken`; `BelongsToTenant` fails closed. The public `/` menu page is gone: guests enter only via the table QR. | Every AI table and query uses the same trait. |
| Providers | `SmsProvider` + mock, `EmailProvider`, `PaymentGateway` (test/disabled), `FileStorageProvider`, `ProviderGuard` (mock refused in production). | Same pattern for `AiProvider`. |
| Settings | `tenants.settings` JSON (theme, charges, VAT, allergens, profile). | Holds AI personality config. No new table needed for v1. |

There is no AI integration, no combos, no offers, no discounts and no conversation storage today.

## 2. Core design

```
Phone ──POST /t/{token}/assistant/messages──▶ AssistantController (tenant from QR token, throttled)
                                              │
                                  ConversationService  (last N turns + cart snapshot + state)
                                              │
                                  AgentRunner  loop (max 5 tool rounds)
                       ┌──────────────┼───────────────┐
                  AiProvider        ToolRegistry     PromptBuilder
              (Gemini/Claude/        search_menu,     personality + rules
               OpenAI-compat/        get_item,        + small menu digest
               Mock)                 cart_*, offers
                                              │
                 existing CartPricer / DishOptions / BillCalculator / BillingService / table cart
                                              │
              ◀── { text, blocks[], cart } ── blocks validated against DB
```

Key rules:
1. **The LLM only returns ids and words.** Cards come from `show_items(ids[])`; the server re-reads every id for that tenant, drops unknown or unavailable ones, and fills in name, photo, price, enabled options, allergens. Any `৳` amount in the model's text that is not in a tool result is stripped or the reply is regenerated.
2. **Cart changes are tools, executed server-side**, with the same validation as the cart API. The reply's "added" wording comes only from a successful tool result. The UI shows the cart from the tool result.
3. **Tenant is never a tool argument.**
4. **Recommend vs order:** `add_to_cart` is allowed when the user's latest message is a direct order, or a yes to a pending suggestion. The conversation stores `pending_suggestion` (set when the AI proposes, cleared on yes or no). Adding a suggestion with no confirmation is rejected with "ask first". Direct orders ("two burgers and a coffee") pass.
5. **Honest options:** if a requested change has no matching enabled option ("less sweet" with no sweetness option), the AI says so and offers the free-text note instead. It never invents an option.

## 3. Database (all `tenant_id` NOT NULL + FK + index)

Menu knowledge (new columns on `menu_items`; `allergens` already exists):
- `ingredients` text, `spice_level` tinyint 0–3, `portion_note` string, `prep_note` text, `is_bestseller` bool, `is_chef_pick` bool, `pairs_with` json (owner-curated item public ids).

Offers (new):
- `combos`: `public_id`, `name`, `description`, `price_minor`, `image_path`, `is_active`, `featured_on` (date, for "today's special"), `valid_from/to`.
- `combo_items`: `combo_id`, `menu_item_id`, `qty`. A combo is a cart line with `combo_public_id`; the server prices it and rejects it if any member is unavailable.
- `offers`: `public_id`, `title`, `kind` (`percent|fixed`), `value`, `applies_to` (item/category/all), `starts_at`, `ends_at`, `is_active`. Applied inside `CartPricer`, so the AI and the normal cart show identical totals. **Needs a ruling on where the discount sits in the charge chain** (see §10, decision 3). Regression tests on today's totals come first.

AI (new):
- `assistant_conversations`: `public_id`, `tenant_id`, `dining_table_id`, `diner_key`, `locale`, `state` json (preferences, rejected item ids, pending suggestion, shown card ids), `last_active_at`. Expires after 3 h, like the cart.
- `assistant_messages`: `conversation_id`, `tenant_id`, `role` (`user|assistant|tool`), `content`, `blocks` json, `tool_calls` json, `tokens_in/out`, `created_at`. Kept 30 days. No phone numbers stored.
- `assistant_usage_daily`: `tenant_id`, `date`, `messages`, `tokens_in`, `tokens_out`, `cost_micro`. Supports per-restaurant caps and later plan metering.

Restaurant AI config in `tenants.settings.assistant` (no table): `enabled`, `name`, `greeting`, `persona` (`casual|premium|professional|energetic`), `languages`, `promo_level` (`off|light|normal`), `upsell`, `custom_instructions` (≤1000 chars), `daily_message_cap`.

## 4. API

Diner (under `t/{token}`, throttled, `X-Diner-Key`, `Idempotency-Key` on writes):
- `POST /assistant/messages` `{conversation_id?, text}` → `{conversation_id, messages:[{text|blocks}], cart?}`. v1 returns the full reply at once; v2 adds an SSE stream.
- `GET /assistant/conversations/{id}` → restore after refresh.
- `GET /assistant/config` → name, greeting, quick starts (no secrets).

Cart (existing, small extension required): `PATCH cart/{line}` currently accepts only `qty`. **Extend it to accept `choices` and `note`**, validated by `CartPricer`/`DishOptions`, so the normal cart and the AI share one path. Add `POST cart/undo` for the last AI change.

Staff: `GET/PATCH dashboard/assistant/settings`, `GET dashboard/assistant/usage`, CRUD for `combos` and `offers`, and the new menu knowledge fields.

## 5. Tools (server functions the model may call)

| Tool | Does | Notes |
|---|---|---|
| `search_menu(query, filters{diet,spice,max_price,category,tags})` | Postgres full-text (+ trigram) over this tenant's enabled, available items; ≤8 results with id, name, short facts | The retrieval step for v1 |
| `get_item(id)` | Ingredients, allergens, enabled options and prices, availability, portion | Missing fields come back as `null`, so the model must say "not listed" |
| `get_offers()` | Active combos, today's specials, offers, best-sellers, chef picks | Only configured data |
| `get_restaurant_info()` | Hours and policies from settings | |
| `show_items(ids[], reason?)` | Emits server-built card blocks | The only way a card appears |
| `get_cart()` | Lines and totals from the backend | |
| `add_to_cart(item_id, qty, choices?, note?)` | Same path as `POST cart` | Rejected for unconfirmed suggestions |
| `update_cart_line(line_id, qty?, choices?, note?)`, `remove_cart_line(line_id)` | Same path as `PATCH cart/{line}` | Lines are referred to by position in the snapshot ("line 2"), mapped server-side |
| `undo_last_change()` | Reverts the last AI cart action | |
| `show_bill()` | Emits the bill block from `BillingService::bill()` | Shows charges by name, rate and amount |
| `call_waiter()` / `request_bill()` | Reuses `service_requests` | |

Ambiguity ("add another one"): the cart snapshot and last-shown cards go into the prompt. If two candidates match, the model calls no cart tool and asks.

Retrieval upgrade path (v2): pgvector embeddings only if keyword search proves weak. Menus are small (30–150 items), so a compact digest fits in the prompt cache and `search_menu` does the rest.

Memory: last ~12 turns verbatim plus `state` json. Older turns are dropped, not summarised, in v1.

## 6. Frontend

Reuse the `Assistant` shell and block contract. Changes in `apps/customer/src/assistant/`:
- `useAssistant()` hook: sends messages, keeps `conversation_id` in `sessionStorage`, applies the returned `cart` at once (no wait for the 4 s poll).
- Server block types: `text`, `cards`, `cart_summary`, `bill`, `options`, `actions`, mapped through the existing `adapt()` layer.
- `FoodCard` extends `ItemsCard`: photo, description, price, spice, diet and allergen chips, availability, quantity stepper, **Customize** (existing option sheet, enabled options only), **Add to cart** (real cart API).
- Typing indicator, error and retry. Falls back to the keyword engine when AI is off, over budget or the provider is down. The menu never depends on AI.
- Text through `tr()`, Bangla added. AI replies follow the diner's language.
- Dashboard: AI settings page, combo and offer editors, usage panel, knowledge fields in the menu editor. Matches the PR 8 design.

## 7. Provider layer

```php
interface AiProvider {
    // messages + tool schemas in, text and/or tool calls out. No tenant data inside.
    public function chat(AiRequest $r): AiResponse;
}
```
Drivers: `MockAiProvider` (tests, CI, dev), `GeminiProvider`, `AnthropicProvider`, `OpenAiCompatibleProvider` (OpenAI, Groq, OpenRouter, Together, DeepSeek, local Ollama/vLLM). Chosen by `AI_DRIVER` in config, never `env()` elsewhere. `ProviderGuard` refuses `mock` in production. Tool schemas are defined once and translated per driver. Prompt caching where supported (system prompt, tool schemas and menu digest are the stable prefix).

### Rough cost (estimate, **verify current price lists before committing**)
Assumed one ordering chat ≈ 8 user turns, 1–2 tool rounds each: ~25–30k input tokens (mostly cached prefix) and ~3k output.

| Option | Approx. per 1,000 chats | Notes |
|---|---|---|
| Free tiers (Gemini Flash-class, Groq/OpenRouter free models) | $0 | Rate-limited, may train on data, no SLA. Fine for dev and 1–3 pilot restaurants. Tool-calling quality varies. |
| Cheap paid small models (Flash-lite/Flash, Haiku class, GPT mini class, open weights via Groq/Together) | ~$3–15 | Best balance. Reliable tool calling. Recommended for launch. |
| Mid-tier (Sonnet / GPT-4.1 class) | ~$40–120 | Better personality and ambiguity handling. Optional premium setting. |
| Self-hosted open model (GPU VPS) | ~$300–800 / month fixed | Only worth it at high volume. Not for MVP. |

Example: 100 restaurants × 40 chats/day = 4,000 chats/day ≈ $12–60/day (about $360–1,800/month) on a cheap paid model. Caps: per-restaurant daily message cap, max 400 output tokens, max 5 tool rounds, 12-turn window, per-IP and per-table throttles.

Recommendation: build against the interface, develop with Mock, pilot on a free tier, then move to a cheap paid model.

## 8. Risks and mitigations

**Pricing and honesty**
- Hallucinated price, discount or item: cards and totals are server-built; model text is checked against tool output; unknown ids dropped.
- "Added!" without success: the reply is assembled after tools run; a failed tool is passed back and the model must say so. Test with a failing cart.
- Wrong total: no tool returns a formula; only `BillCalculator` and `BillingService` output.
- Discounts: new pricing work in `CartPricer`, `BillCalculator` and `OrderPlacer`, with regression tests first.
- Sold-out or changed items: `add_to_cart` re-validates; the cart already marks lines unavailable.
- Options switched off by the restaurant: the AI sees only enabled choices, and `CartPricer` rejects anything else.

**Multi-tenant**
- Tenant only from the QR token. Every query via `BelongsToTenant`. Conversations and messages tied to table and `diner_key`.
- Prompt holds one tenant's data only. Caches keyed by tenant and menu version.
- Tests: tenant A's chat cannot find or add tenant B's item even if the model asks; another tenant's conversation id returns 404; usage rows stay separate.

**Security and abuse**
- Prompt injection from diners and from restaurant-written text (descriptions, custom instructions): treated as untrusted data. Tools can do no more than a diner can already do, and price is never model-controlled. Owner instructions are length-capped and cannot override the rules block.
- Never reveal the system prompt: instruction plus output filter.
- Cost abuse: throttles, caps, 500-character message limit, reject when over budget, fall back to keyword engine.
- Shared table cart: "remove the fries" touches only the diner's own lines by default. Others' lines need confirmation (decision 4).
- Privacy: no phone or name in prompts; logs kept 30 days; API keys server-side only; provider data terms checked before real guest data goes to a free tier.
- Allergens: the AI repeats only recorded data and says "not listed, please ask the staff" otherwise, with a disclaimer.

**Quality**
- Latency 2–6 s per reply on cheap models. Mitigate with a typing indicator, small prompts and streaming in v2.
- Tool-call reliability varies by model. A fixed regression suite (the three reference conversations, plus ambiguous, decline, "don't repeat" and Bangla cases) runs on Mock in CI and on the live model on demand.

## 9. Roadmap

Git: work on `dev`, release to `main` by PR when a milestone is stable, as in `CLAUDE.md`.

| Phase | Scope | Exit check |
|---|---|---|
| **A. Foundations (≈1 wk)** | `AiProvider` + Mock + guard; menu knowledge fields; conversation and message tables; `search_menu` and `get_item` (using existing allergens and options); `POST assistant/messages` on Mock; frontend hook with server cards; keyword engine kept as fallback | Reference conversation 3 passes on Mock; tenant isolation tests |
| **B. Real model + cart control (≈1–1.5 wk)** | One real driver (Gemini or Groq); `PATCH cart/{line}` extended with choices and note; all cart tools; undo; pending-suggestion guard; live cart refresh; bill block from `BillingService`; usage logs and caps | Conversations 1 and 3 work live; failing-cart honesty test; cost per chat measured |
| **C. Offers and personality (≈1–1.5 wk)** | Combos, offers and discounts (after decision 3); today's specials; upsell rules and "don't repeat declined"; AI settings and combo/offer editors; persona templates; Bangla | Conversation 2 works; owner can change persona and see it |
| **D. Hardening and pilot (≈1 wk)** | Streaming, prompt-leak and injection tests, rate limits, retention job, load test, second driver, phone testing | Pilot restaurants live, daily cost report |
| **Later** | Embeddings if needed, voice, per-plan metering, order-history recommendations | |

Total about 4–5 weeks. This is **deferred work in `CLAUDE.md` §1**, so approving this plan also moves AI ahead of "SSLCommerz → subscriptions".

## 10. Decisions needed from the owner
1. Approve moving AI ahead of real SMS and payments (`CLAUDE.md` lists it after).
2. Provider: free tier for dev, and which paid model for the pilot? (Suggest a cheap Gemini Flash or Haiku-class model.)
3. Discounts: do offers reduce the food subtotal before the service charge, supplementary duty and VAT? Restaurants already choose a charge base (`on: food|running`), so this must match that setup. Same open question as the VAT base in `CLAUDE.md` §3.
4. Shared table cart: may the AI edit lines added by other phones? (Suggest: own lines only.)
5. Combos: a priced bundle of existing items (suggested), and is "today's special" a date-based featured flag?
6. Options and notes: when a restaurant has no "less sweet" option, may the AI save the request as a free-text note for staff? (Suggest: yes, and say so to the guest.)
7. Allergens: is the allergen list required before the AI answers allergy questions? Wording of the disclaimer.
8. Languages: English and Bangla only for v1?
