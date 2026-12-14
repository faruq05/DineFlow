# AI waiter: auto-add, cards, speed, grounded claims, streaming (audit and plan)

Status: **plan, no code changed yet.** Audited on `dev` at `d40f0b6`, 2026-12-14. Follows `AI_CONTROL_CENTER_PLAN.md`.

## 1. Audit: what exists

| Area | Today | Where |
|---|---|---|
| Cart | The model can only call `propose_cart_change`; Laravel stores a `pending` proposal, the guest taps Confirm or types yes, then `CartActions::resolve` writes the cart through `TableCartService` | `CartActions.php`, `Confirmation.php`, `TurnRunner.php` |
| Cards | Cards come only from dishes the model passed to `show_items` (`$events['shown']`); none beside a pending confirmation. A dish named in text without `show_items` gets no card | `TurnRunner.php` |
| Menu to the model | The whole menu is **not** sent. The model searches through `search_menu` (max 8 hits, typo tolerant, ambiguity noted). `TurnRunner` loads all dishes in PHP only to check the reply | `Tools.php`, `MenuSearch.php` |
| Prompt | About 4,070 input tokens a turn (measured earlier): 15 rules, style sentences, memory JSON, tool schemas, up to 24 messages / 9,000 characters of history | `ai-service/src/prompt`, `TurnRunner::history` |
| Models | One provider per deployment (`AI_PROVIDER`), one model; one retry after a 9 s stall; turn limit 28 s. No fallback provider, no routing | `providers`, `agent.ts`, `env.ts` |
| Metrics | `assistant_usage`: status, latency, tokens, model, tool ok/failed, guarded count. No time to first token, provider time, timeout or fallback flag | `TurnRunner`, `UsageController` |
| Reply check | `ReplyGuard`: removes sentences with a cart claim, any popularity word, or a price not on the menu. Nothing else (prep time, "light", "special", "best deal", ingredients, availability) | `ReplyGuard.php` |
| Streaming | None anywhere. Laravel waits for the whole Node reply; nginx buffers | `AiClient.php`, `nginx/default.conf` |

## 2. Audit: admin customisation (what the AI can be grounded on)

Menu item (`menu_items`, Menu Editor `MenuEditor.tsx`):

| Wanted | Status | Detail |
|---|---|---|
| Name (EN/BN), description, price, image, emoji | **Available** | |
| Availability | **Available** | `is_available` (sold out switch) |
| Allergens | **Available** | restaurant's own list, per dish |
| Calories | **Partial** | one number, no protein, fat, carbs |
| Preparation time | **Available** | `prep_minutes` |
| Category | **Available** | `menu_categories` |
| Dietary class, spice level | **Partial** | only free-text `tags` ("halal, spicy"); no fixed values, so the AI cannot trust them |
| Ingredients | **Missing** | only inside the free description |
| Selling points | **Partial** | the description is the only text |
| Popularity / ranking | **Missing as a setting.** Sales data exists (`order_items.menu_item_id`, `qty`, orders) but nothing computes it | |
| Featured / recommended | **Missing** | |
| Today's special | **Missing** | |
| Discount / best deal | **Missing** for items. Coupons exist (`Marketing`, single-use codes) but are not item offers | |

Restaurant level: general info **partial** (`branch, address, hours, tagline` in `settings`); AI instructions **available** (one 1,500-character text, `AI Waiter` tab); terminology and policies **missing** (only inside that text); recommendation preference **available** (conservative / balanced / proactive); promotions and announcements **missing**.

Conclusion: the AI has no verified source for popularity, specials, deals, ingredients, spice, diet or "quick", so today it can only stay silent. To let it say these things honestly, owners need fields to set them.

## 3. Rules for each claim

| The AI may say | Only when | Otherwise |
|---|---|---|
| "popular", "best seller" | the dish is pinned by the owner as popular, or its sales rank is in the top N with at least M orders in 30 days (N and M are restaurant settings, defaults 5 and 20) | it says it has no such information |
| "today's special" | the dish has an active special: now is between its start and end, and it is available | not said |
| "best deal", "discount", "save" | an active offer exists on the dish; amounts come from the offer, never computed by the model | not said |
| "quick", "ready in N minutes" | `prep_minutes` is set; only that number is quoted | no time promise |
| "light", "healthy" | not allowed as a verdict. It may quote calories or the owner's own selling-point text | not said |
| "spicy", "mild" | the dish's spice level is set | not said |
| "vegetarian", "halal", "gluten free" | the dish's dietary values include it | not said |
| ingredients | the dish's ingredient list is set | "not recorded, ask staff" |
| allergens | recorded allergens only; an empty list is "not recorded" | staff |
| "best", "finest", "amazing" and similar | never | removed |

All rules read from the database. No restaurant-specific claim is written in code.

## 4. Admin enhancement proposal (decide before building)

Nothing here is built yet. Organised so the Menu Editor stays light:

1. **Menu Editor, one new "For the AI waiter and guests" section per dish:** ingredients (chips), spice level (none / mild / medium / hot), dietary values (vegetarian, vegan, halal, gluten free, dairy free, nut free), a short selling point, "owner pick" switch. Existing calories and prep minutes stay. All optional.
2. **New "Offers and specials" page (Manage group):** today's special (dish, start, end), item offers (percentage off, start, end, label). One list, one form.
3. **AI Waiter settings tab, new "About the restaurant" block:** announcements, policies and terms (short fields, 300 characters each), popularity thresholds. The existing free-text instructions stay.
4. **Popularity:** computed nightly-free, on read, from `order_items` of the last 30 days (cached 1 hour). No new table.

**Decision (Omor, 2026-12-14): yes, an active offer lowers the charged price.** Question was: do offers change what the guest is charged? If the AI says "20% off", the bill must match. Recommended: an active offer lowers the price in `PublicMenu` (the one place prices are read), so the menu, cart, order and bill all agree, and the original price is shown struck through. That touches money rules, so it needs your yes. Without it, offers can only be shown, never promised.

## 5. Implementation plan

Order of work, each stage on `dev` with its own tests:

| # | Stage | New or existing | Main files |
|---|---|---|---|
| 1 | **Auto-add.** `add_to_cart` tool (replaces propose for clear requests). Laravel runs it through `TableCartService` and builds the receipt text itself. A deterministic intent gate (add words in English, Bangla, Banglish, or a bare "I'll take that" with exactly one recently suggested dish) must pass, otherwise the tool returns "ask a question". Ambiguous dish, missing required option or a quantity that does not match gets one short clarification. Confirmation text is never from the model; the existing cart claim removal stays. Change quantity and remove still work. Confirm button removed from the common path. | existing code changed | `CartActions.php`, `Tools.php`, `TurnRunner.php`, `Confirmation.php`, `prompt/index.ts`, `tools/definitions.ts`, customer `live.tsx` |
| 2 | **Cards for every recommendation.** After the reply, Laravel matches dish names in the final text to real menu items (exact name, EN or BN), adds them to the `show_items` ones, removes dishes already carded in the last 6 messages, caps at 4. No card for text that matches nothing. Cards keep the existing add-to-cart button. | small change | `TurnRunner.php`, `Memory.php` |
| 3 | **Speed.** Trim prompt (merge overlapping rules, send memory only when not empty, history 24 → 12 messages and 6,000 characters because the summary and memory exist). Keep search-first (already true). **Routing:** Laravel marks a turn simple (greeting, thanks, one-word menu question, no cart words) and sends `tier: fast`; Node uses `AI_GEMINI_FAST_MODEL`, otherwise the main model. **Timeouts and fallback:** `AI_PROVIDER_TIMEOUT_MS` (default 8,000), one fallback to `AI_FALLBACK_PROVIDER` only when its key is set and its model is on the free list (never paid, never silent: recorded as `fallback` in usage and shown on the Usage tab). A 429 skips the retry. **Metrics:** new columns `ttft_ms`, `provider_ms`, `timed_out`, `fallback_from`, `tier`, `prompt_chars`; Usage tab shows median and 95th percentile. Targets as you gave them; we report measured numbers. | existing + new columns | `agent.ts`, `providers/index.ts`, `env.ts`, `TurnRunner.php`, `UsageController.php`, migration |
| 4 | **Admin fields** (section 4) with Laravel validation, owner only, tenant scoped, Bangla strings, cross-tenant and positive owner tests. | new | migration on `menu_items` and a new `offers` table, `MenuItem.php`, `PublicMenu.php`, `MenuEditor.tsx`, new `Offers.tsx`, `Settings.php` |
| 5 | **Fact validator (`FactGuard`).** Replaces the word-list in `ReplyGuard` with claim types from section 3. Per sentence: *verified* keeps it; *missing* drops the sentence; *contradicted* (price, availability, a dish not on the menu, quantity) drops it and, when the whole reply is empty, replaces it with a server line; *allergen* sentences must match recorded data. The owner's AI settings can tighten (not loosen) it. Playground shows what was removed and why. | existing grown | `ReplyGuard.php` → `FactGuard.php`, `Tools.php` (facts in dish details) |
| 6 | **Streaming.** See section 6. | new | `ai-service/src/server.ts`, `agent.ts`, `AiClient.php`, `AssistantController.php`, `nginx/default.conf`, `Assistant.tsx`, `live.tsx` |
| 7 | **Regression and live runs** (real Gemini, 3 runs per case), docs. | | |

## 6. Streaming design

- **Node:** `POST /internal/ai/turn/stream` returns signed-request NDJSON events: `text` (a validated chunk), `tool`, `done` (usage, timings), `error`. Tool rounds run first without streaming (the model usually emits no text then); the final round uses the provider's stream. Client disconnect aborts the provider call through an `AbortController`.
- **Laravel:** `POST t/{token}/assistant/messages/stream` (same guest token, throttle and tenant checks) returns Server-Sent Events built with `StreamedResponse`, reading Node's stream and sending `typing`, `text`, `cards`, `cart`, `done`, `error`. Header `X-Accel-Buffering: no`; nginx location with buffering off. If the guest disconnects, the upstream call is closed and the partial reply is not saved as complete. The old non-streaming endpoint stays as the fallback.
- **Validation before display:** text is released **one validated sentence at a time**. Laravel runs `FactGuard` on each finished sentence before it is sent, so an unsupported claim is never shown, which means the first words appear after the first sentence ends rather than after the first token. This is the trade-off: strict grounding costs some of the "first token" gain. A typing indicator covers the wait.
- **Cart:** tools execute in the tool rounds, once, by id. Streamed text can never trigger a cart change. The receipt ("Added 1 × Chicken Burger") is sent only after Laravel's `cart` event reports success; the receipt line replaces any model text about adding.
- **Frontend:** the assistant bubble is created on `typing`, grows on `text`, becomes final on `done`. An aborted or errored stream marks the bubble "not finished" and is not stored as a completed reply; the guest can retry. Cancel button during a reply.
- **Failure:** provider error mid-stream sends `error`; partial text already shown stays visible but is labelled incomplete, the saved message is marked incomplete and excluded from later context.

## 7. Risks and limits stated now

- The add intent gate is word-list based; unusual phrasings will get a clarification question, not a wrong add.
- Free-tier speed is set by Google; the 1–2 s and 2–5 s targets may not be met on bad calls. We will report measured median, 95th percentile and timeout counts, not the targets.
- Per-sentence validation delays the first visible text compared with raw token streaming.
- A fallback provider doubles data exposure (both providers see the prompt); only test data until the free-tier terms are checked.
- Offers that change charged prices touch billing (see the open decision).

## 8. Floating Chef and welcome (added 2026-12-14, Omor)

Status: **built** (2026-12-15). The chat id is per browser tab (`X-Chat-Session`), and the server ends a chat once the table's bill is paid.

Audit of `packages/ui/src/Assistant.tsx` and `apps/customer/src/App.tsx`: a draggable orb that opens a draggable floating panel already exists, its position is remembered, and the chat is reloaded from the server on open. So this is mostly small changes, not a new component.

| Wanted | Today | Change |
|---|---|---|
| Icon always visible | Hidden on every screen except the menu, and when the owner's theme says "inline card" | Show on all guest screens (menu, dish, cart, tracking). The owner's "inline" choice keeps the inline card as an extra entry point; the floating icon stays |
| Small dialog, not a page | Already a floating panel | Keep. Mobile: bottom sheet at most 70% of the screen height with the menu still visible above it; desktop: floating panel at the bottom corner |
| Minimise and reopen | Close puts the icon back | Rename to minimise; the conversation and typed text are kept |
| Welcome on QR scan | None | Opens once when the guest first reaches the menu in a dining session. Greeting is the owner's greeting text from AI settings, followed by one fixed server-side line saying it can help explore the menu, recommend and take orders, in the guest's language (restaurant language setting). No model call is needed for it, so it is instant and free |
| No repeat | n/a | A flag per table and guest in `sessionStorage` (`dineflow.welcome.{table}`), set when the welcome opens |
| Chat kept for the session | Server keeps a conversation for 3 hours idle | Tab close ends the welcome flag (sessionStorage); the server conversation continues for the 3-hour idle limit as already approved. A fresh tab shows the welcome again and starts a new conversation. After the table's bill is paid, the guest token is dropped, the welcome flag and chat are cleared, and the next scan starts clean |
| Uses owner's AI settings and menu | Yes | Unchanged |

Files: `Assistant.tsx` (open on mount prop, minimise label, mobile sheet), `App.tsx` (remove the screen and style hiding rules, welcome flag), `Tracking.tsx` or the payment-complete handler (clear flag), `bn.ts`. Tests: welcome opens once, not on second visit in the same tab, icon on every screen, minimise keeps messages, cleared after payment. Schedule: about half a day on top of the rest; it goes first because streaming touches the same chat files.
