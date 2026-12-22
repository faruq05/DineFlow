# Platform finance (DineFlow's own books)

DineFlow is the vendor; restaurants are its customers. Everything here is **platform data**: no `tenant_id` ownership, never read by restaurant APIs, never mixed with `orders`/`payments`/`expenses` of a restaurant (`Modules/Billing` and `Operations\Expense` are restaurant-side and stay untouched).

## What exists today (inspected 2026-12-17)
- Platform admin auth: `users` with `tenant_id NULL` + `role=platform_admin`, Sanctum token with ability `platform`, middleware `platform`, `platform_audit_logs`, `Audit::record`. Overview + restaurant directory/suspend/invite in `Modules/Platform`. App: `frontend/apps/platform`.
- No subscription, plan, invoice, ledger, shareholder or commission code anywhere. Nothing to reuse for finance; build one module, `Modules/PlatformFinance`.
- AI usage already logged per restaurant (`PlatformStats` reads it); used in the usage phase.

## Rules that hold everywhere
- Money = integer minor units + currency. v1 reports in one **platform currency** (`platform_settings.currency`, default BDT). Each row stores its own currency; reports refuse to add mixed currencies.
- Records are **append-only**: invoices, payments, journal rows are never edited in place. Fix = reversal/credit note/void with reason. Every change writes `platform_audit_logs`.
- Invoices snapshot plan name, price, discount, tax, restaurant name/address at issue time.
- Roles/permissions are stored in the DB, checked server-side on every route.

## Tables (by phase)
**1 Access:** `platform_roles(name, permissions json, is_system)`, `users.platform_role_id`, `users.platform_disabled_at`.
**3 Plans/subscriptions/payments:** `plans`(code, name, active), `plan_prices`(plan, interval month|quarter|year, amount_minor), `plan_limits`(plan, key, value; null = unlimited), `plan_features`; `subscriptions`(tenant, plan, interval, status trialing|active|past_due|canceled|expired, price_minor, discount_minor/percent, period_start/end, cancel_at); `subscription_events` (history); `invoices`(number, tenant, subscription, kind subscription|setup|addon|usage|other, lines json snapshot, subtotal/discount/tax/total, status draft|open|paid|void, issued_at, due_at); `payments`(invoice, method, account, amount, status, reference, received_at); `refunds`(payment, amount, reason).
**4 Money:** `finance_categories`(type revenue|expense, kind direct|operating, name), `accounts`(type cash|bank|mfs, opening_balance, currency), `expenses`(category, amount, incurred_on, status unpaid|paid, paid_on, account, vendor, recurring_id, attachment), `recurring_expenses`, `other_income`, `account_transfers`(from, to, amount).
**6 Equity:** `shareholders`, `share_issues`/`share_transactions` (ownership history), `investments`, `commission_agreements`(recipient, type percent|fixed, basis, rate, active window), `commission_entries`(computed, status earned|paid), `distributions`, `distribution_payouts`.
**7 Usage/settings:** `platform_settings`, `provider_credentials`(encrypted with `APP_KEY` via Laravel `encrypted` cast, masked in API), usage read from existing AI log + new `usage_events` for SMS/WhatsApp.

## Calculation rules
- **Revenue (earned)** = paid + open invoices attributed to the service period (subscription invoices recognised evenly over their period; setup/addon/usage on issue date) + other income. Void invoices excluded. A subscription renewal creates exactly one invoice per period (unique `subscription_id + period_start`), so revenue is never duplicated.
- **Collected cash** = payments received − refunds, by `received_at`. **Receivables** = open invoice total − payments applied. Collected cash is never called revenue.
- **Expenses (incurred)** by `incurred_on` regardless of paid; **payables** = unpaid expenses; **paid expenses** by `paid_on`.
- **MRR** = sum over active subscriptions of price ÷ interval months (after discount). Excludes canceled/expired/trialing.
- **P&L:** revenue − direct costs (expense categories of kind direct: hosting, AI API, SMS/WhatsApp) = gross profit; − operating expenses = net profit; margin = net ÷ revenue (null when revenue is 0). Contractual commissions are expenses (operating); profit distributions and transfers are **not**.
- **Account balance** = opening + inflows (payments, other income, transfers in, investments) − outflows (paid expenses, refunds, transfers out, distributions, commission payouts). Transfers net to zero across accounts.
- **Ownership %** = holder shares ÷ total issued shares, as of a date, from the share ledger. **Distributable profit** = net profit for the period − already distributed; distributions pay by ownership % at the record date.
- **Commission** = percent × basis (revenue collected / net profit / subscription revenue of referred restaurants) or fixed per period, calculated per period and stored as entries; outstanding = earned − paid.

## Critical rules (Omor, 2026-12-21)
These rules prevent wrong financial results. Every phase must keep them.

| Event | Financial effect |
|---|---|
| Subscription invoice issued | Revenue recognised over the service period, not on issue |
| Subscription payment received | Cash increases; receivable decreases |
| Invoice remains unpaid | Receivable remains |
| Refund processed | Cash decreases; refund reduces collected cash |
| Expense incurred | Expense increases, whether paid or unpaid |
| Expense paid | Cash decreases; payable decreases if previously recorded |
| Account transfer | One account decreases, another increases; no revenue or expense |
| Restaurant subscription cancelled | Stop future service-period recognition; keep revenue already earned |
| Restaurant upgrade | Clip the overlapping service periods (the newer period takes over on its start day) |
| Shareholder invests | Cash and shareholder capital increase; not revenue |
| Shareholder receives distribution | Cash and distributable profit decrease; not an operating expense |
| Commission earned | Commission liability increases; P&L expense treatment starts in Phase 6 |
| Commission paid | Cash and outstanding commission decrease |

**How the code applies them (Phase 5, `Modules/PlatformFinance/Recognition.php`):**
- A subscription invoice's total is shared over the days of its whole paid period. Only days up to the point it stops (a plan change or an immediate cancellation) are earned. Earned days never exceed the service delivered; the rest stays **unearned (deferred)**.
- Upgrade: the older period is clipped on the newer period's start day. Its days after that are not earned, and the newer period earns from its own start.
- Immediate cancellation: service stops on the cancellation day. Revenue already earned stays earned. The unearned remainder is **not** recognised.
- Open decision for Omor: what happens to the unearned remainder of a cancelled or upgraded period (refund, credit on the next invoice, or recognise on cancellation as non-refundable). Until he decides, it stays deferred and is shown as such, never as revenue.

## Traceability (required for every figure)
Every financial number the admin sees must open to the records that produced it. No typed totals, no duplicate accounting entries, and no figures that disagree with the transaction records.
- Earned revenue → the invoices (with their service-period share) and other income records behind it.
- Receivables → the unpaid invoice balances.
- Expenses → the individual expense records.
- Direct costs → the hosting, AI and messaging expense records.
- Cash → the account transactions behind it.
- Commission outstanding → the earned and paid commission records.
- Shareholder distributions → the distribution entries.

Each figure is computed from these records only. A drill-down endpoint returns the same records the total was summed from, so the two cannot drift apart.

**Status (2026-12-21):**
- Profit and loss (Phase 5): figures are computed from the records; the monthly table shows the rows behind each total. Drill-down is built: `GET /platform/finance/profit-loss/records?line=…&from=…&to=…` returns the invoices (with the share of each service period earned), other income, expenses and payments/refunds behind each line. Subscriptions, other revenue, direct costs, operating costs and cash are clickable on the Profit and loss page.
- Overview, receivables and cash: computed from the records; drill-down to be added.
- Shareholders, commissions and distributions (Phase 6): built as entries. Ownership is the share ledger summed to a date (`Ownership`); investments are cash plus an issue row; distributions are split by the record-date holdings (largest remainder, so payouts add up exactly) and cap at distributable profit; commission entries store their basis and count as operating costs on the period end. Each figure opens its rows: shares open the holder's ledger, investments and distributions list their records, and commission entries list every accrual and payment. Investments, paid distributions and paid commission move account balances; none of them is revenue or a P&L cost, except commission.

## Phase 7: usage, settings, credentials, online payment (built 2026-12-21)
- **Settings** (`platform_settings`, `PlatformSettings`): company name, payment provider (`mock` | `sslcommerz`), unit cost of an SMS and of 1,000 AI tokens. Only declared keys exist.
- **Credentials** (`platform_credentials`, `Vault`): secrets are encrypted with `PLATFORM_CREDENTIALS_KEY` from `.env` (`base64:` + 32 random bytes; never committed, never in the database). Only the last 4 characters are returned. With no key set nothing is stored. Live credentials are refused outside production. Production values are set by the owner.
- **Usage** (`Platform/Http/PlatformUsageController`): AI calls and tokens from `assistant_usage`, SMS codes from `otp_challenges`, per restaurant per month; estimated cost = count x unit cost (not shown until a unit cost is set); beside costs actually recorded as expenses (ai, messaging, hosting). Counts open the log rows. WhatsApp is not set up.
- **Online payment** (`PaymentFlow`, `Payments/*`): a restaurant owner starts a payment for an invoice; the payment is recorded only after the gateway itself says paid (`verify`), once per attempt, then the invoice settles as usual. `MockPlatformGateway` is for development and is refused in production. `SslcommerzPlatformGateway` is a stub that refuses to start a payment until it is connected, so nothing can look paid by accident. To connect SSLCommerz: fill `initiate()` and `verify()`, save its credentials in Settings, switch the provider.
- **Test vs real money:** a mock payment is stored with `is_test = true`, counts against the invoice, is shown as Test, can not be refunded, and is left out of collected cash, the P&L cash figure and account balances.

## Validations
Amounts > 0 integers; paid expense needs account + date; payment cannot exceed invoice balance; refund ≤ payment − prior refunds; transfer needs two different accounts of the same currency; ownership shares ≥ 0 and issued total > 0; distribution ≤ distributable; plan price per interval unique; one open subscription per restaurant.

## Permissions (phase 1)
`overview.view`, `restaurants.view|manage`, `plans.view|manage`, `payments.view|record|refund`, `finance.view|manage`, `reports.view`, `shareholders.view|manage`, `usage.view`, `settings.manage`, `admins.manage`, `audit.view`. Built-in role **Super admin** has all and cannot be edited or removed; the last active super admin cannot be disabled.

## Messaging, monitoring and credential slots

- **Messaging** (`Platform/Messaging/MessageSender`, table `platform_messages`): SMS, WhatsApp and email from DineFlow, each with a provider chosen in Settings. `mock` sends nothing and is refused in production. Email can use the server mailer or the SMTP slots. **The real SMS and WhatsApp adapters are not written**; choosing them refuses to send.
- **Monitoring** (`Platform/Monitoring`): live checks (database, cache, queue, scheduler heartbeat, storage, disk, AI service, providers), a launch readiness list and recent errors. No secrets or exception messages are returned.
- **Credential slots** (`Platform/CredentialSlots`): SSLCommerz, SMS, WhatsApp and SMTP fields, filled in Settings, encrypted with `PLATFORM_CREDENTIALS_KEY`. Filling SSLCommerz or SMS slots does not switch them on until their adapters are written.
- Domain and server fields in Settings are a record only; the server is configured in its `.env`.
