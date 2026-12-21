# DineFlow: troubleshooting, security checks and testing

Status as of 2026-12-14. Branch `dev` at `25b85be`, which includes the guest-token work. `main` is untouched at `96c9a50`.

Legend: **Verified** means someone ran it and saw the result. **Reviewed** means checked by reading the code and tests, not by running an attack. **Open** means not done yet.

---

## 1. Troubleshooting history

### 1.1 Docker and WSL (Windows, Docker Desktop, WSL 2)

| Issue | Root cause | Fix | Status |
|---|---|---|---|
| Host port 5432 in use | Native Windows PostgreSQL (14 and 19) listens on 5432 | Docker Postgres is mapped to host **5434** (5433 is also a native service). Do not stop the native services without asking. | Fixed |
| `docker compose build` hangs for 30+ min | Stuck build output | Rebuild with `--progress=plain` (finished in under a minute) | Fixed |
| Commands hang, Docker unresponsive | Docker Desktop stuck | Start it from the CLI | Fixed |
| `queue` service fails to start | Compose service had `image` but no `build` | Added `build` | Fixed |
| Uploads fail with missing GD | PHP image extension not installed | Added `gd` to `docker/php/Dockerfile` | Fixed |
| Mock SMS returns 500 | Bind-mounted `laravel.log` is root-owned, php-fpm runs as `www-data` | `LOG_CHANNEL=stderr` in compose | Fixed |

Useful commands (CMD):

```bat
docker desktop start
docker compose -f docker/compose.yml up -d
docker compose -f docker/compose.yml ps
docker compose -f docker/compose.yml logs --tail=100 app
```

### 1.2 Composer and dependency installation

| Issue | Root cause | Fix | Status |
|---|---|---|---|
| `composer` not found | Composer not installed on the PC | Installed to `~/bin/composer.phar` (sha256 checked) with a wrapper | Fixed |
| XAMPP PHP missing zip, pgsql, intl, sodium | Extensions not enabled | `C:\Users\User\php-conf.d\dineflow.ini` | Fixed |
| `pest --init` hangs on a prompt | Interactive prompt | Do not run it | Avoid |
| `composer install` fails with "Could not authenticate against github.com" in the cloud sandbox | Authentication to GitHub failed for dist downloads. The sandbox had no `COMPOSER_AUTH`, and the environment token did not work for Composer. | Omor ran the backend suite on his own machine, so it was verified there, not in the sandbox. | Open for the sandbox only |
| Laravel installer adds Boost `CLAUDE.md` and `AGENTS.md` | Installer default | Deleted. The root `CLAUDE.md` is canonical. | Fixed |
| Sanctum missing from vendor | `install:api` did not pull it | `composer require laravel/sanctum` | Fixed |

Install and test (CMD):

```bat
docker compose -f docker/compose.yml run --rm app composer install
docker compose -f docker/compose.yml exec app php artisan migrate
```

### 1.3 Git branch sync and merge conflicts

| Issue | Root cause | Fix | Status |
|---|---|---|---|
| Guest-token branch diverged from `dev` | Coupon work (PR #18) merged to `dev` while guest tokens were in progress | `git merge origin/dev` into `claude/guest-tokens-wip`. Conflict in `backend/app/Modules/Ordering/OrderPlacer.php` resolved by keeping the coupon code in the request hash and the guest-owned line path. | Fixed |
| Test changes not pushed while tests were unverified | Work kept on the WIP branch until the full suite passed | Pushed only to `claude/guest-tokens-wip`. `dev` got a fast-forward after Omor's green run. | Fixed |
| Local `dev` shows "1 and 2 different commits" against `origin/dev` | Local history had the AI plan commits not yet pushed | Fast-forward of `dev` to `origin/claude/guest-tokens-wip`. Reflog confirmed every earlier commit is in the new history. | Fixed |

Check sync (Git Bash or CMD):

```bat
git fetch origin
git status -sb
git log --oneline origin/dev..HEAD
git log --oneline HEAD..origin/dev
```

### 1.4 Pest database deadlock with concurrent runs

| Issue | Root cause | Fix | Status |
|---|---|---|---|
| `ArchitectureTest` failed during `migrate:fresh` with a Postgres deadlock | Two Pest processes ran at once against the same `dineflow_test` database. This is test infrastructure, not app code. | Run one Pest process at a time. Do not run the suite in two terminals. | Fixed (procedure) |

Test runs always use `dineflow_test`. `tests/TestCase.php` refuses any database not ending in `_test`.

### 1.5 Guest-token test failures

| Run | Failures | Root cause | Fix |
|---|---|---|---|
| Run 1 | 5 failed, 1 skipped | Two guests verified the same phone within one minute (OTP limit of one code per phone per minute). `CouponTest` used the old body shape with a single cart. `GuestOwnershipTest` used PHP `+` on arrays, which does not override keys. The repeated-key expectation was wrong. | Commit `1778347`. Assertions kept, setup corrected. |
| Run 2 | 3 failed, 1 skipped | `CouponTest` used `lines.0.id` from the shared table cart (another guest's line). The helper returned all table lines as "theirs". The repeated-key test sent the second request with the first guest's header (403). | Commit `c397f48`. Helpers keep only the guest's own lines (`mine`). |
| Run 3 | 3 failed, 1 skipped (includes the deadlock in 1.4) | Line 80 of `GuestOwnershipTest` passed `$theirs` (whole array) to `cartOf` instead of `$theirs['guest']`. Repeated-key test still used the first guest's token. | Commit `25b85be`. Final run green on Omor's machine. |

Note: `OpenApiTest` also needs `POST /t/{token}/guests` in `docs/openapi.json`. It was added in `1778347`. It was skipped locally until the docs folder was mounted.

### 1.6 Playwright `ECONNREFUSED` on port 8010

| Issue | Root cause | Fix | Status |
|---|---|---|---|
| Playwright cannot reach the API on 8010 | Port 8010 is the separate E2E API (`api-e2e`, profile `e2e`, database `dineflow_e2e`). The main stack on 8000 does not serve tests. The E2E service was not started. | Start the `e2e` profile. The config was not changed. | Fixed (procedure) |

### 1.7 Missing E2E Docker services

The E2E stack needs `e2e-db` (creates `dineflow_e2e`) and `api-e2e` (port 8010). Neither runs with a plain `up -d`.

```bat
docker compose -f docker/compose.yml --profile e2e up -d e2e-db api-e2e
curl http://127.0.0.1:8010/up
```

Check that `/up` answers before running the browser tests.

### 1.8 `Could not open input file: vendor\bin\pest`

| Issue | Root cause | Fix | Status |
|---|---|---|---|
| Pest "cannot open input file" inside the app container | The path after `docker compose exec app php` runs inside the Linux container, where `\` is not a path separator. A Windows-style `vendor\bin\pest` names a file that does not exist. | Use forward slashes for every path inside the container: `php vendor/bin/pest`. Windows-side paths such as `-f docker/compose.yml` also accept forward slashes. | Fixed (docs had the wrong form) |

If it still fails with forward slashes, check that dependencies are installed in the `backend_vendor` volume:

```bat
docker compose -f docker/compose.yml exec app ls vendor/bin/pest
docker compose -f docker/compose.yml run --rm app composer install
```

`composer install` only fills the volume. It does not delete it or the database.

---

## 2. Security checks: guest-token review

Reviewed at `25b85be` by reading `backend/app` and the tests. The review did not run an external pentest.

### 2.1 Verified (tests run and passed on Omor's machine)

- Guest token is server-issued (`GuestTokens::issue`) as 32 random bytes, hex encoded.
- Only the SHA-256 hash is stored (`table_guests.token_hash`, unique). A test checks the raw token is not in the database.
- Missing or bad `X-Guest-Token` on cart routes returns 401.
- A token issued for table A returns 401 on table B (cross-table rejection).
- Cross-guest cart edit (PATCH on another guest's line) returns 403. The owner's own PATCH still works.
- Client-sent `cart_line_ids` that belong to another guest return 409, and the other guest's lines stay in the cart.
- Client-sent `lines` in the order body are ignored. Totals come from the server.
- Cross-tenant access returns 401 and is tested per endpoint, with a positive owner test beside it.
- The guest token is not included in the cart payload.
- Phone mismatch on order placement returns 403. The positive case works.
- Repeated `Idempotency-Key` from another guest's token returns 409.

### 2.2 Reviewed (code read, not separately tested)

- Server-side pricing: `CartPricer` and `BillCalculator` price from the database. Frontend prices are not used.
- OTP linking: `verifyOtp` writes `verified_phone` and `verified_at` to the calling guest only. The order requires both the guest's verified phone and a valid OTP verification token.
- Guest-token frontend (`frontend/apps/customer/src/api.ts`): on a 401 from a `/t/` call, the saved token is cleared and the call is retried once.

### 2.3 Open, or not covered by a test

- No test for an orders POST with a missing or foreign guest token. Expected 401, not yet asserted.
- No test that `verifyOtp` links the phone only to the calling guest.
- Legacy cart lines with a null `guest_id` cannot be edited and expire after 3 hours. This is documented in the AI plan, but there is no test.
- Staff cart management does not exist yet. The plan says staff keep full control. When it is built, it needs its own ownership rules and tests.

---

## 3. Testing summary

| Suite | Result | Where run | Command |
|---|---|---|---|
| Pest backend (PostgreSQL `dineflow_test`) | Passed | Omor's machine, Docker, after `25b85be` | `docker compose -f docker/compose.yml exec app php vendor/bin/pest` |
| Pest backend after the AI waiter Laravel side (`597db74`+) | 118 passed, no errors (owner's machine, 2026-12-14) | Owner's machine, Docker | `docker compose -f docker/compose.yml exec app php vendor/bin/pest` |
| Playwright E2E | 3 of 3 passed | Omor's machine, after the `e2e` profile was started | see below |
| Frontend unit tests | Passed (api-client 3/3, theme 10/10, i18n 2/2, mocks 5/5, ui 6/6, dashboard 3/3). Customer app result not captured in the last run. | Sandbox | `cd frontend` then `pnpm test` |
| Typecheck | Passed after the merge | Sandbox | `cd frontend` then `pnpm -r typecheck` |
| Lint | 0 errors, 2 existing warnings in `packages/ui/src/Assistant.tsx` (exhaustive-deps) | Sandbox | `cd frontend` then `pnpm lint` |

### 3.1 E2E journeys (`frontend/e2e/dine-in.spec.ts`)

1. **Main dine-in journey:** scan QR, order, kitchen status, bill, cash, table close.
2. **VAT and charges:** owner sets VAT and picks which charges it covers.
3. **Coupon:** a coupon made in the admin lowers the guest's bill, once only.

### 3.2 Commands (Windows CMD)

Start the E2E stack once:

```bat
docker compose -f docker/compose.yml --profile e2e up -d e2e-db api-e2e
```

Run the browser tests:

```bat
cd frontend
pnpm e2e -- --trace off
```

Use `--trace on` only to debug a failure. Tracing slows the run.

Run the backend suite:

```bat
docker compose -f docker/compose.yml exec app php vendor/bin/pest
```

Run frontend checks:

```bat
cd frontend
pnpm -r typecheck
pnpm test
pnpm build
```

---

## 4. Known issues and future improvements

Non-blocking findings from the guest-token review:

- `TableCartController::payload` writes `last_seen_at` on every cart GET. The UI polls every 4 seconds per guest, so this adds steady write load. Suggested fix: write only when the value is more than a minute old.
- `table_guests` rows are never cleaned up. Rows accumulate with each token issued. Suggested fix: a scheduled job that removes guests with no cart lines and no activity after a set period.
- The verified phone on a guest never expires. The OTP verification token still expires after 30 minutes, and orders need both, so the risk is low. Decide whether the guest's verified phone should also expire.
- Missing test: an orders POST with a missing or foreign guest token (expect 401).
- Missing test: `verifyOtp` links the phone only to the calling guest.
- Frontend: a 401 from any `/t/` call clears the guest token. Tracking routes do not use `ResolveTableGuest`, so this clears the token more often than needed. Harmless, but worth narrowing.

Pending work from the AI waiter plan (`docs/AI_WAITER_PLAN.md`) is not started. Phase A (the Node.js LangChain.js sidecar) waits for a go-ahead.

Release gate: do not open a PR to `main` until `pnpm e2e` passes on Omor's machine. This is now confirmed for the 3 E2E tests. Merge to `main` is still pending Omor's go-ahead.

---

## 5. Documentation rules

- Keep this file concise and developer-friendly. Use copy-paste Windows CMD commands.
- Keep fixed issues, known limitations and pending work in separate sections.
- Do not claim a security check or test passed unless it was run and its result is recorded here.
- Update this file when troubleshooting, a security review or a major test run is completed.
- Do not put personal details, tokens or passwords in this file.

Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_0124wc2qUPs1gySAuBA2HqCX
