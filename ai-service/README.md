# DineFlow AI service

Node.js + TypeScript sidecar that runs the AI waiter with LangChain.js. Design: `docs/AI_WAITER_PLAN.md` (§2).

Rules it keeps:
- Laravel is the source of truth. This service holds no business state and has no database access.
- Every request between the two is HMAC-signed (60 s window, replay cache). The tenant and guest come from Laravel's envelope, never from model arguments.
- Real model calls only. There is no mock provider. When a free quota runs out the turn returns `503 {error: unavailable, kind: quota}`. It never switches provider or to a paid model by itself.
- Paid models are refused unless `AI_ALLOW_PAID=true`. The free-model lists in `src/config/env.ts` are candidates, not confirmed: Google's docs do not list free-tier model IDs (check AI Studio), and Groq's page does not mark which models are on the Free plan. Confirm both, then set `AI_FREE_MODELS_GEMINI` / `AI_FREE_MODELS_GROQ`. Use keys from a project with billing off. Groq's `llama-3.1-8b-instant` and `llama-3.3-70b-versatile` were shut down on 2026-08-16.

## What exists
| Path | Does |
|---|---|
| `src/config/env.ts` | The only place env is read. Free-model guard, secret length check. |
| `src/auth/signing.ts`, `envelope.ts` | Request signing, replay cache. The envelope is an opaque string signed by Laravel. |
| `src/providers/index.ts` | Gemini and Groq through LangChain.js, quota error classing. |
| `src/tools/` | Tools (`search_menu`, `get_dish_details`, `get_restaurant_allergens`, `show_items`, `add_to_cart`) and the signed Laravel client. |
| `src/agent.ts` | One turn: model, at most 5 tool rounds, token usage. |
| `src/server.ts` | `GET /health`, `POST /internal/ai/turn`. |

The tools call Laravel's `/internal/ai/tools/{name}` (served on nginx port 8081, Docker network only). `show_items` and `add_to_cart` are added in Phase A part 2; `add_to_cart` needs `guest_confirmed: true` and only touches the envelope guest's own cart.

## Environment variables
`AI_INTERNAL_SECRET` (32+ chars, required, same value in Laravel), `AI_PROVIDER` (`gemini` or `groq`), `GEMINI_API_KEY`, `GROQ_API_KEY`, `AI_GEMINI_MODEL`, `AI_GROQ_MODEL`, `AI_ALLOW_PAID` (default `false`), `AI_FREE_MODELS_GEMINI`, `AI_FREE_MODELS_GROQ`, `LARAVEL_INTERNAL_URL`, `AI_PORT`, `AI_TURN_TIMEOUT_MS`, `AI_TOOL_TIMEOUT_MS`.

## Run (Windows CMD)
```bat
cd ai-service
npm ci
npm run typecheck
npm test
```
Live model tests (real calls, free tier):
```bat
set AI_LIVE_TESTS=1
set GEMINI_API_KEY=your-key
npm test
```
Docker (off by default, set `AI_INTERNAL_SECRET` and a key in `docker/.env`):
```bat
docker compose -f docker/compose.yml --profile ai up -d --build ai
```
