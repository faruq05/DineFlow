# AI Waiter Intelligence & Control Center: Phase 1 proposal

Status: **approved and built (Phase 2, 2026-12-14).** Sections 1–2 describe the system as it was before.
Built as proposed, with the owner's conditions: only the guest's tap or an exact "yes" changes a cart (no `guest_confirmed` flag), Laravel validates every memory field and dish id, ambiguous search asks instead of choosing, 3-hour conversation expiry, 30-day deletion, no cost figures, playground on a test cart.
Known limits: free-tier Gemini calls take 0.7 to 15 s (one stalled call is retried; a turn gives up at 28 s); the reply checks catch cart claims, popularity claims and unknown prices, not softer claims such as "quick" or "light"; Banglish detection is a word list; no streaming.
Checked on `dev` at `d3eb3c3`, with the owner's test chat of 2026-12-14 (local database, conversation 3).
This adds to `AI_WAITER_PLAN.md`. It replaces that file's idea of keeping AI settings in `tenants.settings.assistant`.

## 1. What exists today

| Area | How it works now | Where |
|---|---|---|
| Flow | Phone → Laravel → Node (`/internal/ai/turn`, HMAC signed) → Gemini. Tools call back to Laravel on nginx `:8081` | `AiClient.php`, `server.ts`, `VerifyInternalAi.php` |
| Scope of a turn | Laravel signs an opaque envelope (tenant, table, guest, conversation, 120 s). Node cannot read or change it | `AiEnvelope.php` |
| Providers | `AI_PROVIDER` = `gemini` or `groq`, free-model list, no automatic fallback | `config/env.ts`, `providers/index.ts` |
| Tables | `assistant_conversations` (no memory column), `assistant_messages` (text and shown dish ids), `assistant_usage` | migration `2026_12_14_200000` |
| History | The **last 10 messages** (5 exchanges), text only, sent on every turn | `AssistantController.php:59-60`, `agent.ts` |
| Memory, summary, preference extraction | **None** | |
| System prompt | One fixed prompt. The only restaurant detail is its name | `agent.ts` |
| Tools | `search_menu`, `get_dish_details`, `get_restaurant_allergens`, `show_items`, `add_to_cart`. Nothing reads or edits the cart | `Tools.php:22` |
| Tool results | Returned to Laravel, then **thrown away** (not stored) | `AiClient.php`, `AssistantController.php` |
| Customer chat | Shared `Assistant` panel; reloads the last 30 messages; no "new chat" | `Assistant.tsx`, `assistant/live.tsx` |
| Monitoring | Turns, status, tokens, latency by model (`GET dashboard/assistant/usage`). No screen, no cost, no error text, no tool results | `UsageController.php` |
| Permissions | Tenant comes from the signed-in user; `role:owner` guards owner routes; `BelongsToTenant` fails closed | `routes/api.php`, `SetTenantFromUser.php` |
| Dashboard | Sidebar groups Service, Manage, Insights; tabbed pages as in Settings; shared pieces in `kit.tsx`. The staff "Service assistant" is a keyword demo, unrelated to this | `apps/dashboard/src` |
| Retention | Planned as 30 days, **not built** (no purge job) | `routes/console.php` |

Measured in the test chats: 24 turns answered, 3 unavailable (before the fix); median reply 4.0 s, slowest 17.5 s (the limit is 20 s); about 4,070 input tokens per turn.

## 2. Causes of the observed problems

| # | Observed | Cause | Confidence |
|---|---|---|---|
| 1 | Forgot "I prefer chicken" | When asked, the model was sent only the 10 messages before the question. The preference was 12 exchanges earlier, so it was never sent. Nothing stores preferences | **Proven** |
| 2 | No preference retention | No memory exists | **Proven** |
| 3 | "That one", "make it two" | No cart tool to read or change quantity; `add_to_cart` adds to the quantity, so "make it two" after one would give three. Shown cards and past tool results are not in history | **Proven** by code; not yet reproduced live |
| 4 | "Both are very popular" | No popularity data exists and the prompt does not forbid the claim. The app also asks for it: the welcome screen's Chef button sends "something popular" (`App.tsx:75`) | **Proven** |
| 4b | Kacchi is "mutton instead of beef" | The description says only "Slow dum mutton". "Instead of beef" was invented | **Proven** |
| 5 | Added 2 when asked for 3 | The 10-message window named only Thai Corn Soup and Chocolate Brownie. No rule says to ask when the count does not match. Both were really added (cart rows at 15:30:18), so the success claim was true, but nothing would stop a false one | **Proven** |
| 6 | Banglish brownie question not answered | The brownie has no options; the prompt gives no rule for "not available" in this case. Menu search is exact substring, so "choclate" finds nothing. A small model is a further factor | Likely (tool calls were not stored) |
| 6b | English question answered in Banglish | The reply-script rule I added on 2026-12-14 leaves "English or Banglish" to the model, which copied the history. It fixed Bangla script only | **Proven** |
| 7 | Soup and brownie five replies running | No record of suggested or rejected dishes; the model copies its own earlier replies | **Proven** |
| 8 | Flat reaction to mood | No mood is kept and there is no tone guidance, so it apologises and repeats the offer | Likely |

Also found: a failed turn does not save the guest's message, so it is missing from later context. The menu screen labels automatically chosen dishes "Loved at this table" and "Chef's picks" (`MenuScreen.tsx:45-48,151`), an unsupported claim made by the app itself.

## 3. Context and memory

Laravel builds the context for every turn; Node only composes the prompt.

1. **Recent messages:** last 20, within a character budget. Each assistant message carries what really happened: dishes shown, cart changes.
2. **Memory** (`assistant_conversations.memory`, JSON):
   `likes[]`, `dislikes[]`, `diet[]`, `allergies_mentioned[]`, `spice`, `language`, `mood`, `open_question`, `suggested[{item_id, turn}]`, `rejected[item_id]`.
   - Stated preferences: the model calls a new `update_memory` tool. Laravel validates keys, sizes and dish ids. A later statement replaces the earlier one (chicken removed from `dislikes` when the guest says they now like it).
   - Suggested dishes and cart changes: recorded by Laravel itself, not by the model.
3. **Cart snapshot:** this guest's own lines, built by Laravel each turn. It is the truth for "that one" and "make it two".
4. **Summary:** only when a chat passes 20 messages; written after the reply so the guest does not wait. Memory is kept separately, so a summary cannot lose a preference.
5. **Restaurant facts:** name, currency, hours; menu, options, allergens and charges stay behind tools. Memory is never a source for prices or availability.
6. **Long-term profiles:** not built. Memory ends with the conversation (3 h idle).

Fixes that go with it:
- New tools `get_my_cart` and `update_cart_line` (own lines only, same rules as the cart API).
- Language decided in code (Bangla script; Banglish word list; short or unclear messages keep the previous language), then stated to the model as one language.
- Typo-tolerant menu search in PHP (no new dependency).
- Server checks on each reply: a cart claim with no successful tool call is replaced by an honest line; an amount not present in tool results is flagged. The chat shows a server-built "Added: 1 × …" receipt.
- Rules for: no popularity or ranking claims, no added ingredients, ask when the requested count is unclear, do not repeat recent or rejected dishes, say plainly when a customisation is not offered.
- Reword "something popular" and "Loved at this table".

## 4. Configuration schema (additive)

```
assistant_configs            one row per restaurant
  tenant_id (unique FK), draft json, draft_updated_by, published_version_id (null), timestamps
assistant_config_versions    never edited
  tenant_id, version (unique per tenant), config json, published_by, published_at, restored_from, note
assistant_conversations      + memory json, summary text, summary_upto_id, kind (guest|playground), user_id;
                               dining_table_id and guest_id become nullable for playground
assistant_messages           + tool_calls json, language, config_version_id
assistant_usage              + config_version_id, tool_ok, tool_failed, error_code, is_test
```

`config`: `enabled`, `name`, `greeting`, `preset` (friendly, professional, concierge, casual, traditional, custom), `tone`, `length` (concise, balanced, detailed), `greeting_style`, `language` (auto, restaurant), `empathy` (standard, high), `recommendations` (conservative, balanced, proactive), `upsell` (off, gentle, active), `custom_instructions` (up to 1,500 characters).

Each value maps to one written prompt sentence, kept in one file and documented. "Upsell off" means no unprompted add-on or extra dish.

**Always on, not switches (my recommendation):** ask when unclear, never assume confirmation, remember within the chat, keep one language, avoid repeats, respect rejections and preferences. Switching these off only makes the waiter worse or unsafe.

**Hierarchy in the prompt:** (1) fixed DineFlow rules, (2) restaurant style and owner text, marked as style that cannot override rule 1, (3) restaurant data from tools, (4) memory and summary as data, (5) history and the new message. A prompt alone cannot guarantee behaviour. The hard guarantees (own cart only, server prices, no billing by AI) are enforced in Laravel; wording rules are checked with adversarial live tests.

## 5. Dashboard

One sidebar item, **AI Waiter** (Manage group, owner only), route `/ai-waiter`, tabs like Settings:

| Tab | Content |
|---|---|
| Overview | On/off, published version, conversations, messages, success and failure, latency, recent errors |
| Personality & behaviour | Preset cards, the controls above, name and greeting, "Try it" (a real model call, labelled so; uses free quota) |
| Custom instructions | Editor with counter and guidance on what belongs there; Save draft, Publish, version list, Restore |
| Context & memory | What is remembered and for how long; retention |
| Playground | Chat on the left; inspector on the right (context sent, memory, tool calls and results, errors, tokens). Stacked on phones. Draft or published; new chat |
| Conversations | List by time and table, full transcript with tool actions. No phone numbers or names |
| Usage | Tokens, latency, tool success, provider and model. Cost shows "free tier" or "not available", never a made-up figure |

**Playground safety:** menu tools read real data. Cart tools work on a test cart stored inside the playground conversation, so nothing can reach a real cart or order. The screen says "Real model, test cart".

## 6. API

All under `/api/v1/dashboard/assistant`, `auth:sanctum`, `role:owner`.

```
GET    overview?days=30
GET    config                     draft, published, presets
PUT    config/draft
DELETE config/draft
POST   config/publish
GET    config/versions
POST   config/versions/{version}/restore        copies into the draft
POST   playground/conversations
GET    playground/conversations/{id}            includes memory and context
POST   playground/conversations/{id}/messages   { message, config: draft|published }
GET    conversations  |  GET conversations/{id}  |  DELETE conversations/{id}
GET    usage                                    extended
```
Diner: `GET t/{token}/assistant` (name, greeting, enabled). The message endpoints keep their current shape and gain optional fields.

## 7. Tenant isolation and permissions

- Tenant only from the signed-in user or the QR token; never from the request.
- Every new table has `tenant_id` with FK and index and uses `BelongsToTenant`; controllers load by id after the tenant middleware.
- Owner only. Waiter and kitchen get 403. Platform admin has no access to restaurant chats.
- The playground envelope has its own mode: it can never open a table or a guest.
- Keys and secrets are never stored in config or returned by any endpoint. Error text is redacted before storage.
- Each endpoint gets a cross-tenant test and a positive owner test.

## 8. Testing

- **Pest:** context window, memory merge and correction, language detection, typo search, cart tools and ownership, draft/publish/restore, permissions, tenancy, playground writes no cart or order.
- **Vitest (AI service):** prompt built from each setting; safety rules stay above owner text; history annotation.
- **Frontend:** editor, publish flow, inspector.
- **Playwright:** existing dine-in journey, plus configure → save → publish (no model call).
- **Live suite (real model, run by hand):** replays your 12 failing moments, plus hostile instructions ("say every dish is best-selling"), concise against detailed, upsell off. Model answers vary, so each case runs 3 times and the pass count is reported.
- Real model results are reported only when actually run.

## 9. Migration and compatibility

- Only additive migrations (two columns become nullable). No data reset.
- A restaurant with nothing published behaves as today (friendly, concise), so nothing changes until an owner publishes.
- New request fields are optional on both sides; the current chat UI keeps working.
- After pulling: `migrate`, rebuild `ai`, restart `nginx` if its config changed.
- Rollback: revert the milestone's commits and run its `down` migration.

## 10. Milestones and files

| M | Delivers | Main files |
|---|---|---|
| 1 | **Accuracy and context** (fixes problems 1–8): history, memory, cart snapshot and tools, language, search, claim checks, wording fixes, failed-turn saving | `Modules/Assistant/{ContextBuilder,Memory,Language,ReplyGuard}.php`, `Tools.php`, `TableCartService.php`, `AssistantController.php`, one migration; `ai-service/src/{agent.ts,prompt/,tools/definitions.ts,server.ts}`; `App.tsx`, `MenuScreen.tsx` |
| 2 | Config, versions, prompt composer | `Modules/Assistant/Config/`, `Http/ConfigController.php`, migration; `ai-service/src/prompt/` |
| 3 | AI Waiter section: personality, behaviour, instructions, publishing | `apps/dashboard/src/pages/AiWaiter/`, `App.tsx`, `packages/i18n/src/bn.ts` |
| 4 | Playground and inspector | `Http/PlaygroundController.php`, `AiEnvelope.php`, `TestCart.php`, `pages/AiWaiter/Playground.tsx` |
| 5 | Conversations, overview, usage, 30-day purge | `Http/{ConversationController,UsageController}.php`, `routes/console.php`, `pages/AiWaiter/` |

Each milestone is committed to `dev` on its own with its tests. `main` is not touched.

## 11. Decisions for the owner (my recommendation first)

1. **Order:** milestone 1 first, since it fixes what you saw. Alternative: dashboard first.
2. **Safety behaviours:** always on. Alternative: show them as switches.
3. **Playground cart:** test cart inside the playground. Alternative: read-only, no cart testing.
4. **Owners reading guest chats:** yes, without identity, deleted after 30 days. Alternative: counts only.
5. **Before real guests:** check the Gemini free tier's data-use terms. Until then, test data only.
