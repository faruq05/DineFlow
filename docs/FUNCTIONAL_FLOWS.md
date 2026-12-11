# DineFlow — Functional Flows

Complete flow charts: **customer → order → payment done → table closed**, plus restaurant side and DineFlow platform side.
Dine-in only. No takeaway or delivery. Diagrams use Mermaid (render in GitHub, VS Code with a Mermaid extension, or Obsidian).

**Legend:** 🟦 Customer · 🟩 DineFlow system · 🟧 Restaurant staff · 🟪 DineFlow platform admin

---

## 0. Flow index

| # | Flow | Side | Phase |
|---|---|---|---|
| 1 | Master end-to-end flow | All | P0–P5 |
| 2 | Customer journey (detailed) | Customer | P2–P4 |
| 3 | Order lifecycle | System / Staff | P3–P4 |
| 4 | Payment flows (restaurant + online) | All | P3 / P5 |
| 5 | Restaurant onboarding and setup | Restaurant | P1–P2 |
| 6 | Restaurant daily operations | Restaurant | P4 |
| 7 | Menu management | Restaurant | P2 |
| 8 | AI assistant | Customer / System | P6 |
| 9 | Hosted page and iframe embed | Customer / System | P7 |
| 10 | Platform admin (DineFlow side) | Platform | P1 / P8 |
| 11 | Growth flows (feedback, loyalty, marketing) | All | P9 |
| 12 | Failure and edge cases | All | P3–P5 |

---

## 1. Master flow: customer arrives → payment done → table closed

```mermaid
flowchart TD
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef stf fill:#FFEDD5,stroke:#EA580C,color:#111;
    classDef err fill:#FEE2E2,stroke:#DC2626,color:#111;

    A["Customer sits at table and scans QR"]:::cus
    B["Resolve QR token to tenant, branch and table"]:::sys
    C{"Token valid and active?"}:::sys
    E1["Show friendly error: please ask staff"]:::err
    D{"Branch open and ordering enabled?"}:::sys
    E2["Show closed or ordering-paused message"]:::err
    F["Open new table session or join active one"]:::sys
    G["Show themed menu in customer language"]:::sys
    H["Customer browses menu or uses AI assistant"]:::cus
    I["Add items with variants and modifiers to shared cart"]:::cus
    J["Cart validated: availability, rules, live prices"]:::sys
    K["Customer taps Place order"]:::cus
    L["Enter name and phone"]:::cus
    M["Send OTP"]:::sys
    N{"OTP correct?"}:::sys
    E3["Retry, resend after cooldown, or ask staff"]:::err
    O["Submit order with idempotency key"]:::cus
    P["Backend recomputes prices, taxes, totals"]:::sys
    Q["Create order status New, payment Unpaid, save snapshot"]:::sys
    R["Realtime alert on dashboard and kitchen"]:::sys
    S{"Staff accepts?"}:::stf
    T["Order Cancelled, customer sees reason"]:::err
    U["Accepted then Preparing then Ready then Served"]:::stf
    V["Customer sees live status on phone"]:::cus
    W{"Order more?"}:::cus
    X["Customer requests bill"]:::cus
    Y["System builds running bill for the whole session"]:::sys
    Z{"Payment method?"}:::cus
    P1["Pay at restaurant: staff records cash, card or mobile payment"]:::stf
    P2["Pay online: gateway of this restaurant"]:::cus
    P3["Server verifies payment: signed webhook or provider status API"]:::sys
    PD["Payment status Paid"]:::sys
    CL["Staff closes table session after settlement"]:::stf
    END["Session token invalid, table free, receipt available"]:::sys
    FB["Optional feedback prompt"]:::cus

    A --> B --> C
    C -- No --> E1
    C -- Yes --> D
    D -- No --> E2
    D -- Yes --> F --> G --> H --> I --> J --> K --> L --> M --> N
    N -- No --> E3 --> M
    N -- Yes --> O --> P --> Q --> R --> S
    S -- Reject --> T
    S -- Accept --> U --> V --> W
    W -- Yes --> H
    W -- No --> X --> Y --> Z
    Z -- Restaurant --> P1 --> PD
    Z -- Online --> P2 --> P3 --> PD
    PD --> CL --> END --> FB
```

---

## 2. Customer journey (detailed)

```mermaid
flowchart TD
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef err fill:#FEE2E2,stroke:#DC2626,color:#111;

    S1["Scan QR or open hosted link"]:::cus
    S2["Language auto-detected, switch EN or BN"]:::cus
    S3["Landing: restaurant brand, table number, branch"]:::sys
    S4["Browse categories, search, filters: dietary, allergens, spice"]:::cus
    S5["Open item: photo, price, options, allergens"]:::cus
    S6["Choose variant and modifiers, notes, quantity"]:::cus
    S7{"Option rules satisfied?"}:::sys
    S7E["Show which choice is required"]:::err
    S8["Add to cart, running total shown"]:::cus
    S9{"Someone else at table?"}:::sys
    S9Y["Shared cart syncs across devices of the same table session"]:::sys
    S10["Review cart: edit, remove, instructions"]:::cus
    S11{"Any item sold out or price changed?"}:::sys
    S11Y["Notify, update cart, ask to confirm"]:::err
    S12["Checkout: name, verified phone, optional email"]:::cus
    S13["Optional marketing consent checkbox, unticked by default"]:::cus
    S14["Choose payment: pay at restaurant or online if enabled"]:::cus
    S15["Place order: button locks to prevent double tap"]:::cus
    S16["Order confirmation with order number"]:::sys
    S17["Live tracking: New, Accepted, Preparing, Ready, Served"]:::cus
    S18["Add more items: new order in same session"]:::cus
    S19["View running bill: items, tax, service charge, discounts, total"]:::cus
    S20["Request bill or pay online"]:::cus
    S21["Payment confirmed screen and receipt"]:::sys
    S22["Optional rating and feedback"]:::cus

    S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7
    S7 -- No --> S7E --> S6
    S7 -- Yes --> S8 --> S9
    S9 -- Yes --> S9Y --> S10
    S9 -- No --> S10
    S10 --> S11
    S11 -- Yes --> S11Y --> S10
    S11 -- No --> S12 --> S13 --> S14 --> S15 --> S16 --> S17
    S17 --> S18 --> S4
    S17 --> S19 --> S20 --> S21 --> S22
```

**Customer rules**
- Guest only: no account or password. Phone is verified once per session or device, per restaurant policy.
- Cart prices shown are estimates. **The server's total is final.**
- If AI, SMS marketing or WhatsApp is down, menu ordering still works.

---

## 3. Order lifecycle (state machine)

Order state and payment state are **independent**.

```mermaid
stateDiagram-v2
    [*] --> New: customer submits
    New --> Accepted: staff accepts
    New --> Cancelled: staff rejects or order expires
    Accepted --> Preparing: kitchen starts
    Accepted --> Cancelled: cancelled with reason
    Preparing --> Ready: kitchen done
    Preparing --> Cancelled: cancelled with permission and reason
    Ready --> Served: waiter serves
    Served --> Completed: table session closed
    Cancelled --> [*]
    Completed --> [*]
```

| Rule | Detail |
|---|---|
| Every transition | Logged with actor, time, reason, and pushed to the customer in realtime |
| Illegal transitions | Rejected by the state machine (e.g. Served to Preparing) |
| Cancel after Preparing | Needs permission and reason; payment handled separately |
| Edits after submit | Only through staff action, with audit; never by client |

---

## 4. Payment flows

### 4a. Payment state machine

```mermaid
stateDiagram-v2
    [*] --> Unpaid
    Unpaid --> Pending: online payment started
    Unpaid --> PartiallyPaid: partial amount recorded
    Unpaid --> Paid: staff records full payment
    Pending --> Paid: verified by webhook or status API
    Pending --> Failed: provider reports failure or timeout
    Failed --> Pending: customer retries
    Failed --> Unpaid: customer switches to pay at restaurant
    PartiallyPaid --> Paid: remainder settled
    Paid --> Refunded: authorised refund with audit
    Refunded --> [*]
    Paid --> [*]
```

### 4b. Pay at restaurant (default, works for every tenant)

```mermaid
flowchart LR
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef stf fill:#FFEDD5,stroke:#EA580C,color:#111;

    A["Customer requests bill"]:::cus --> B["Staff sees bill request on dashboard"]:::stf
    B --> C["Staff reviews running bill, applies permitted discount"]:::stf
    C --> D["Customer pays cash, card terminal or mobile wallet at the restaurant"]:::cus
    D --> E["Staff records method and amount"]:::stf
    E --> F["System validates amount, stores audit entry"]:::sys
    F --> G["Payment status Paid, receipt generated"]:::sys
    G --> H["Staff closes table session"]:::stf
```

### 4c. Online payment (restaurant's own merchant account)

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant FE as Customer app
    participant API as DineFlow API
    participant GW as Restaurant's gateway
    participant ST as Staff dashboard

    C->>FE: Choose Pay online
    FE->>API: Start payment with idempotency key
    API->>API: Recompute amount, create payment attempt Pending
    API->>GW: Create session using this tenant's encrypted credentials
    GW-->>API: Payment URL
    API-->>FE: Redirect URL
    FE->>GW: Customer pays on gateway page
    GW-->>FE: Redirect back, not proof of payment
    GW->>API: Signed webhook
    API->>API: Verify signature, check provider status, match amount and currency
    alt Verified and not seen before
        API->>API: Mark Paid in transaction, store event
        API-->>FE: Realtime Paid
        API-->>ST: Realtime Paid
    else Duplicate event
        API->>API: Ignore safely
    else Invalid or mismatch
        API->>API: Reject, log, alert
    end
```

**Payment rules**
- Redirect is never proof. Only server verification sets `Paid`.
- DineFlow never holds funds. Money goes to the restaurant's own gateway account.
- Mock gateway simulates success, failure, timeout, duplicate and invalid signature for testing. It is blocked in production.

---

## 5. Restaurant onboarding and setup

```mermaid
flowchart TD
    classDef stf fill:#FFEDD5,stroke:#EA580C,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef adm fill:#EDE9FE,stroke:#7C3AED,color:#111;

    R1["Owner registers, verifies email"]:::stf
    R2["Tenant created with plan trial and entitlements"]:::sys
    R3["Create first branch: name, address, hours, timezone"]:::stf
    R4["Set currency, language, tax rules, service charge"]:::stf
    R5["Invite staff: manager, cashier, kitchen, waiter"]:::stf
    R6["Assign roles and permissions"]:::stf
    R7["Build menu: categories, items, options, allergens, photos"]:::stf
    R8["Create tables and generate unique QR codes"]:::stf
    R9["Choose theme: logo, colors, fonts"]:::stf
    R10["Payments: pay-at-restaurant is on by default"]:::sys
    R11{"Want online payments?"}:::stf
    R12["Add own gateway credentials, run Verify credentials"]:::stf
    R13["Go-live checklist: menu, tables, tax, staff, test order"]:::sys
    R14["Print QR codes, place on tables"]:::stf
    R15["Restaurant live"]:::sys

    R1 --> R2 --> R3 --> R4 --> R5 --> R6 --> R7 --> R8 --> R9 --> R10 --> R11
    R11 -- Yes --> R12 --> R13
    R11 -- No --> R13
    R13 --> R14 --> R15
```

---

## 6. Restaurant daily operations

```mermaid
flowchart TD
    classDef stf fill:#FFEDD5,stroke:#EA580C,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;

    O1["Staff logs in, selects branch"]:::stf
    O2["Live dashboard: tables, open sessions, active orders"]:::sys
    O3["New order alert with sound and badge"]:::sys
    O4{"Accept?"}:::stf
    O5["Reject with reason, customer notified"]:::stf
    O6["Accept, optionally set prep time"]:::stf
    O7["Kitchen display: ticket appears"]:::sys
    O8["Kitchen marks Preparing"]:::stf
    O9["Kitchen marks Ready, waiter alerted"]:::stf
    O10["Waiter serves, marks Served"]:::stf
    O11["Customer sees every update live"]:::cus
    O12["Bill requested: dashboard shows bill alert"]:::sys
    O13["Cashier opens running bill for table session"]:::stf
    O14["Apply permitted adjustments with reason, audited"]:::stf
    O15["Settle: record payment or confirm online payment"]:::stf
    O16["Close table session, table becomes free"]:::stf
    O17["End of day: daily report, open-session check"]:::stf

    O1 --> O2 --> O3 --> O4
    O4 -- No --> O5 --> O2
    O4 -- Yes --> O6 --> O7 --> O8 --> O9 --> O10 --> O11
    O10 --> O12 --> O13 --> O14 --> O15 --> O16 --> O17
```

| Staff role | Typical access |
|---|---|
| Owner | Everything for the tenant |
| Manager | Branch ops, menu, staff, reports, discounts |
| Cashier | Bills, payments, table close |
| Kitchen | Kitchen display, status updates |
| Waiter | Tables, serve status, bill requests |
| Custom roles | Permission-level toggles per tenant |

---

## 7. Menu management

```mermaid
flowchart LR
    classDef stf fill:#FFEDD5,stroke:#EA580C,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;

    M1["Create or edit category, item, variant, modifier"]:::stf --> M2["Validate: price, option rules, required fields"]:::sys
    M2 --> M3["Set availability: branch, time window, sold out"]:::stf
    M3 --> M4["Upload photo, store, create sizes"]:::sys
    M4 --> M5["Publish"]:::stf
    M5 --> M6["Menu snapshot rebuilt by queue job"]:::sys
    M6 --> M7["Customer menu updates, AI context refreshes"]:::sys
    M3 --> M8["Quick sold-out toggle from dashboard"]:::stf --> M7
```

Existing orders keep their **snapshot** of names, options and prices when the menu changes.

---

## 8. AI assistant (optional layer)

```mermaid
flowchart TD
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef err fill:#FEE2E2,stroke:#DC2626,color:#111;

    A1["Customer types or taps a suggestion"]:::cus
    A2{"AI enabled and within plan and rate limits?"}:::sys
    A2N["Show manual menu, AI unavailable notice"]:::err
    A3["Build context: tenant rules, language, tone, allergen disclaimer"]:::sys
    A4["AI provider call with tenant-scoped tools"]:::sys
    A5["Tools: search_menu, get_item, check_availability, suggest_cart_action"]:::sys
    A6["Tools read the database for this tenant only"]:::sys
    A7["AI replies using real menu data"]:::sys
    A8{"AI proposes cart change?"}:::sys
    A9["Backend validates item, options, availability, price"]:::sys
    A10["Customer confirms, item enters the same shared cart"]:::cus
    A11["Log usage, tokens, cost estimate per tenant"]:::sys
    A12["Provider error or timeout: fallback message, menu still works"]:::err

    A1 --> A2
    A2 -- No --> A2N
    A2 -- Yes --> A3 --> A4 --> A5 --> A6 --> A7 --> A8
    A8 -- Yes --> A9 --> A10 --> A11
    A8 -- No --> A11
    A4 -. error .-> A12
```

**AI never** sets prices, applies discounts, grants points, marks payments, or reads another tenant's data. Allergen answers include the restaurant's disclaimer.

---

## 9. Hosted page and iframe embed

```mermaid
flowchart TD
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef err fill:#FEE2E2,stroke:#DC2626,color:#111;

    E1["Restaurant website loads DineFlow widget script with widget id"]:::cus
    E2["Loader checks widget id and page origin against allowlist"]:::sys
    E3{"Allowed?"}:::sys
    E3N["Do nothing and log"]:::err
    E4["Mount sandboxed iframe of hosted ordering app"]:::sys
    E5["Validated postMessage handshake, session token issued"]:::sys
    E6["Same customer flow as QR, table QR token still required to order"]:::cus
    E7["Fallback link: open hosted page in new tab"]:::cus

    E1 --> E2 --> E3
    E3 -- No --> E3N
    E3 -- Yes --> E4 --> E5 --> E6
    E4 -. blocked or failed .-> E7
```

Hosted URL format: `https://app.dineflow.example/{restaurant-slug}/t/{qr-token}` (final domain TBD).

---

## 10. Platform admin (DineFlow side)

```mermaid
flowchart TD
    classDef adm fill:#EDE9FE,stroke:#7C3AED,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef stf fill:#FFEDD5,stroke:#EA580C,color:#111;

    P1["Restaurant signs up"]:::stf --> P2["Tenant created, trial plan, entitlements applied"]:::sys
    P2 --> P3["Platform admin: tenant list, status, plan, usage"]:::adm
    P3 --> P4{"Action"}:::adm
    P4 -->|"Change plan or limits"| P5["Update plan data, entitlements recalc centrally"]:::adm
    P4 -->|"Support access"| P6["Audited impersonation with reason and time limit"]:::adm
    P4 -->|"Suspend or reactivate"| P7["Ordering stops, data kept, customers see paused page"]:::adm
    P4 -->|"Monitor"| P8["Queues, errors, webhook failures, AI usage, SMS usage"]:::adm
    P4 -->|"Manage feature flags"| P9["Enable modules per plan or tenant"]:::adm
    P2 --> P10["Usage metering: branches, staff, orders, AI messages, SMS"]:::sys
    P10 --> P11{"Limit reached?"}:::sys
    P11 -- No --> P10
    P11 -- Yes --> P12["Soft block feature, show upgrade prompt to owner"]:::sys
    P12 --> P13["Subscription lifecycle: trial, active, past due, cancelled (simulated until real billing)"]:::sys
```

---

## 11. Growth flows (after M1)

### 11a. Feedback and reviews
```mermaid
flowchart LR
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef stf fill:#FFEDD5,stroke:#EA580C,color:#111;

    F1["Order Paid, session closed"]:::sys --> F2["Feedback prompt on customer screen"]:::cus
    F2 --> F3{"Rating"}:::cus
    F3 -- "Low" --> F4["Private alert to manager with comment"]:::stf --> F5["Staff follow-up logged"]:::stf
    F3 -- "High" --> F6["Invite public review link, optional"]:::cus
    F3 --> F7["Stored for analytics"]:::sys
```

### 11b. Loyalty and coupons
```mermaid
flowchart LR
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;

    L1["Payment status Paid"]:::sys --> L2["Loyalty job with idempotency key"]:::sys
    L2 --> L3["Points ledger entry, tier check"]:::sys
    L3 --> L4["Customer sees points and rewards"]:::cus
    L4 --> L5["Redeem coupon or reward at checkout"]:::cus
    L5 --> L6["Backend validates eligibility, applies discount, one-time use enforced"]:::sys
```
Points are granted **only after payment is verified Paid**, never on order creation.

### 11c. Marketing automation
```mermaid
flowchart LR
    classDef sys fill:#DCFCE7,stroke:#16A34A,color:#111;
    classDef stf fill:#FFEDD5,stroke:#EA580C,color:#111;
    classDef cus fill:#DBEAFE,stroke:#2563EB,color:#111;

    G1["Consent captured at checkout: purpose, source, time, policy version"]:::sys
    G2["Segments: new, returning, inactive, high spend"]:::sys
    G3["Owner builds campaign or automation rule"]:::stf
    G4{"Customer consented and not opted out?"}:::sys
    G5["Send via SMS, email or WhatsApp adapter, queued"]:::sys
    G6["Skip and log"]:::sys
    G7["Delivery status, unsubscribe link, results in analytics"]:::cus

    G1 --> G2 --> G3 --> G4
    G4 -- Yes --> G5 --> G7
    G4 -- No --> G6
```

---

## 12. Failure and edge cases

| Situation | System behaviour |
|---|---|
| Invalid, revoked or expired QR | Friendly error, ask staff; no tenant data leaked |
| Branch closed or ordering paused | Menu viewable, ordering disabled with message |
| Item sold out while in cart | Cart updates, customer informed before checkout |
| Price changed while customer browsing | Server price wins, customer confirms updated total |
| Double tap on Place order | Idempotency key returns the same order, no duplicate |
| OTP not received | Resend with cooldown; restaurant-configured fallback (e.g. staff-assisted) |
| Too many OTP requests | Rate limit per phone, device and IP |
| Customer closes browser mid-order | Session persists; cart restored by session token |
| Two people at same table | Shared cart in one table session; each order tracked |
| Staff rejects or ignores order | Reject with reason; auto-expire policy for unaccepted orders |
| Kitchen cancels after Preparing | Needs permission and reason; payment adjusted separately, audited |
| Customer pays online but closes tab | Webhook still marks Paid; screen reflects on return |
| Webhook delayed | Payment stays Pending; status API polled; staff can see Pending |
| Webhook duplicated | Ignored safely via event ledger |
| Invalid signature or amount mismatch | Rejected, logged, alert raised |
| Gateway down | Show pay-at-restaurant option; order not lost |
| Partial payment | Status Partially Paid; remainder tracked on bill |
| Refund | Permission, reason, audit; payment state Refunded |
| AI provider down or rate limited | Notice shown, manual menu continues |
| Tenant suspended or plan limit reached | Paused page or feature soft-block with upgrade prompt |
| Staff tries another tenant's record | 403/404, no data returned, attempt logged |
| Provider mock enabled in production | App refuses to start with clear error |

---

## 13. Flow → module → phase map

| Flow | Modules | Phase |
|---|---|---|
| QR scan and table session | QRManagement, TableSessions | P2–P3 |
| Menu browse and cart | Menu, Cart | P2–P3 |
| Checkout and OTP | Customers, Notifications (SMS adapter) | P3 |
| Pricing and order creation | Billing, Ordering | P3 |
| Dashboard, kitchen, bill, close | RestaurantOperations | P4 |
| Online payment and webhooks | Payments | P5 |
| AI assistant | AIOrdering | P6 |
| Embed and hosted page | Domains, Branding | P7 |
| Plans, metering, platform admin | Subscriptions, UsageMetering, Tenancy | P1 / P8 |
| Feedback, loyalty, marketing, CRM | Feedback, Loyalty, MarketingAutomation, CRM | P9 |
