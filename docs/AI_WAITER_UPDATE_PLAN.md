# AI Waiter: behaviour, speed, safety and streaming (audit and plan, 2026-12-14)

## 1. What the audit found

| Area | Today | Consequence |
|---|---|---|
| Cart | The model can only call `propose_cart_change`; `CartActions` waits for a tap or "yes" | Extra step on every add |
| Dish cards | Only dishes the model passes to `show_items` | A dish named in text can have no card |
| Speed | Up to 3–4 model calls a turn (search → show cards → answer); no dishes given up front; about 6,000 input tokens a turn; typical 6 s, 1 in 20 over 12 s | Slow |
| Provider failure | One retry of a stalled call; no fallback; no first-token timing | A Gemini outage means no assistant |
| Reply checks | `ReplyGuard`: cart claims, popularity, unknown prices | Specials, offers, "quick", "healthy", diet, allergen and meat claims are not checked |
| Streaming | None; `php-fpm` allows only 5 workers, and a chat turn uses two | Streaming needs more workers |

## 2. Admin panel audit (what a restaurant can configure today)

| Item-level (Menu editor) | State | Notes |
|---|---|---|
| Ingredients | Missing | Only the free-text description |
| Allergens | Available | An empty list means "not recorded"; there is no "checked, contains none" |
| Nutritional information | Partial | Calories only |
| Spice level | Partial | A free-text tag "spicy", no level |
| Preparation time | Available | "Minutes to cook" |
| Category and dietary classification | Available | Category; dietary words are free-text tags |
| Availability | Available | "On sale" switch |
| Popularity or sales ranking | Missing | Sales exist in order data (daily report shows top dishes) but nothing feeds the assistant |
| Featured / recommended | Missing | |
| Special offers and discounts | Missing | Only single-use follow-up coupons on a whole order |
| Today's special | Missing | |
| Best deal / value | Missing | |
| Descriptions and selling points | Partial | Description; no separate selling points |

| Restaurant-level | State | Notes |
|---|---|---|
| General information | Available | Name, branch, address, hours, tagline |
| AI response instructions | Available | AI Waiter → Custom instructions, versioned |
| Terminology and policies | Partial | Only inside the instructions text |
| Recommendation preferences | Available | Recommendations and extra-item controls |
| Promotions and announcements | Missing | |

## 3. Claim rules

| Claim | Allowed only when | Today |
|---|---|---|
| Dish, price, availability | It is on the menu, with that price, on sale | Checked |
| Cart added or changed | Laravel did it in this turn; the server writes the sentence | Checked |
| Popular, best-seller | Real sales or an owner pin (proposal below) | Never stated |
| Today's special, offer, discount, best deal | Configured by the owner with dates (proposal below) | Never stated |
| Quick, minutes | The dish has a preparation time (`ai.quick_minutes`, 15) | Checked |
| Calories | The recorded number | Checked |
| Vegetarian, vegan, halal, gluten-free | The dish carries that tag | Checked |
| Healthy, light, fresh, homemade | The restaurant's own description or tags say so | Checked |
| Allergen presence | Recorded on the dish | Checked |
| "Safe", "free of" an allergen | Never | Removed; guest sent to staff |
| Meat in a dish | The dish's name, description, tags or options say so | Checked |
| "The best", "healthiest" and similar | Never | Removed |

An unsupported or contradicting sentence is removed (not regenerated: that would double the wait).

## 4. Implementation plan

Existing and reused: `CartActions` validation and apply, `TableCartService`, `MenuSearch`, `Memory`, `Summarizer`, signed envelope, versioned settings, usage log, dish card component.

| Part | New work | Files |
|---|---|---|
| Add to cart directly | `change_cart` tool applies adds and increases when the guest's message is an order (checked in code); removals, decreases and unclear messages still ask; one apply per turn; a failed turn after an apply still reports it | `CartActions`, `OrderIntent` (new), `Tools`, `TurnRunner`, `definitions.ts`, `prompt` |
| Cards | Every menu dish named or shown gets a card; no repeat of the previous reply's cards; none for invented names | `TurnRunner`, `DishMentions` (new) |
| Speed | Matching dishes sent with the message; `show_items` removed; shorter rules and history; per-call timeout; free fallback provider (Groq); optional stronger model for complex messages; timings and fallback counts | `MenuContext` (new), `TurnRunner`, `agent.ts`, `providers`, `env.ts`, usage migration, `UsageController`, dashboard Usage |
| Safety | Claim rules above | `ReplyGuard`, `config/ai.php` |
| Streaming | Node streams lines, Laravel re-sends checked sentences as SSE, React shows them as they arrive; cancel and errors handled; more php-fpm workers | `server.ts`, `agent.ts`, `AiClient`, `AssistantController`, `live.tsx`, `Assistant.tsx`, `docker/php` |

## 5. Proposed admin panel additions (not built: waiting for the owner)

1. **Menu editor, a folded "For the AI waiter" section:** ingredients, spice level (none, mild, medium, hot), "we recommend this" switch, up to two selling points, "allergens checked".
2. **A "Featured and offers" page:** today's special and best-value picks, each with start and end dates; announcements.
3. **Popularity from real sales:** top 3 dishes of the last 30 days, only once there are at least 30 served orders, with an owner override.
4. **AI settings:** a "policies and wording" box next to custom instructions.

Recommendation: build 1 to 4, with offers as **announcements only**. A real discount changes bills and is a separate billing decision.

## 6. Built (2026-12-15)

Section 5 was built later the same day, after the owner approved it, with one change from the recommendation: offers **do** lower the charged price (owner, 2026-12-14). Offers have their own page; announcements and policies are in the AI Waiter settings.

Sections 1 to 4 are built and on `dev`.

- **Cart:** `change_cart` applies a clear order at once; the confirmation sentence is written by Laravel after the cart write succeeded. Removals and reductions still ask. "I'll take that" after several suggestions asks which one.
- **Cards:** every available dish a reply names; not ones just ordered, already in the cart, or still on screen, unless the guest names them.
- **Speed:** matching dishes travel with the message; `show_items` removed; shorter prompt and history. Settings: `AI_CALL_TIMEOUT_MS` (7000), `AI_FALLBACK_PROVIDER` (`groq` in the local stack, free models only), `AI_STRONG_MODEL` (off).
- **Streaming:** sentence by sentence, so nothing unchecked is shown. Stop button; a cut-off reply is never saved as an answer.
- **Servers:** php-fpm now has 20 workers (a streamed turn holds one while the AI service calls back on another).

### Measured with real Gemini (free tier, local machine)

| | Result |
|---|---|
| First sentence | 1.1 to 2.5 s without a tool call; 3 to 8 s with one |
| Stalls | Some calls are silent for over 7 s; Groq then finishes the turn (about 8 s) |
| Input tokens | about 2,500 to 3,000 without a tool call, 5,000 with one, 9,000+ with two (was about 6,000 typical) |

The targets (first words in 1 to 2 s, whole reply in 2 to 5 s) are met only for replies that need no tool. The free tier's stalls are the main limit.

### Known limits

- Claim checks match words in English, Bangla and Banglish; an unusual wording can slip through.
- Order detection is a word list: a miss costs the guest one confirmation tap.
- Groq does not report token counts for streamed replies, so its tokens show as 0.
