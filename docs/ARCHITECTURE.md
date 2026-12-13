# DineFlow — Architecture

A modular monolith: one Laravel API, two React apps, one PostgreSQL database shared by all restaurants.

```
diner phone ── apps/customer ─┐
                              ├── /api/v1 ── Laravel ── PostgreSQL
staff screen ─ apps/dashboard ┘                     └── Redis (cache, queue), Mailpit (dev mail)
```

## Backend (`backend/`)
| Folder | Holds |
|---|---|
| `app/Modules/<Name>` | One feature: `Http` controllers, `Models`, services. Modules: Auth, Billing, Customers, Menu, Operations, Ordering, Platform, QRManagement, Tenancy. |
| `app/Support` | Shared pieces: Tenancy, Money, Sms, Storage, Config guards. |

## Rules the code enforces
- **Tenant isolation.** Tenant models use `BelongsToTenant`, which fails closed with no tenant. The tenant comes from the signed-in user (`SetTenantFromUser`) or the table's QR token (`ResolveTableFromToken`), never from the client.
- **Money.** Integer minor units plus currency. Totals are computed on the server (`BillCalculator`); order lines keep their own copy of names and prices.
- **Providers.** SMS, payments and file storage sit behind interfaces. Only mocks exist for SMS and payments, and the app refuses to start in production with them (`ProviderGuard`).
- **Production settings.** `EnvironmentGuard` refuses to start with debug on, no key, no database password or a local QR address.
- **Repeat requests.** Order and payment requests need an `Idempotency-Key`; `App\Support\Idempotency` replays the first result or refuses a reused key.
- **State.** Order state and payment state are separate. Status changes are logged.

## Frontend (`frontend/`)
`apps/customer` (diner) and `apps/dashboard` (staff, platform admin). Packages: `theme` (tokens), `ui` (components), `api-client`, `i18n` (English and Bangla), `mocks` (types, demo menu, money formatting). Screens poll; there are no websockets yet. Components use theme tokens, never raw colors.

## Checks
CI (`.github/workflows/ci.yml`) runs Pint, Larastan, Pest on PostgreSQL, ESLint, the type checker, Vitest and the builds.
