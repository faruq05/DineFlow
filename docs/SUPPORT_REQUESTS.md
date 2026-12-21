# Help and subscription requests (stage 8, built 2026-12-17)

Built as proposed, with these choices: attachments sit on the private `local` disk and are served only through signed-in routes (an internal note's files never reach the restaurant); one open subscription request per restaurant (database index); approving issues an invoice (kind subscription, linked to the subscription only for a renewal, so an unpaid upgrade never turns a working plan past due); the invoice carries the new period, and Process copies that period onto the subscription; plan changes start a new period today and staff can enter a credit for unused time on approval (no automatic proration). Only the owner role sees the restaurant screens.

Two separate workflows that link the Restaurant Admin to the Platform Admin. Neither is an external form: both live in the apps, use the existing sign-ins, and write to the existing platform audit log.

## What exists today (inspected)
- Restaurant dashboard: sidebar `NAV` in `apps/dashboard/src/App.tsx`, roles `owner|waiter|kitchen`; a "Notifications" page that is derived from live service requests and orders (no stored notifications).
- Files: `FileStorageProvider` / `LocalFileStorage` on the `public` disk (menu images). Attachments need a **private** disk, so a new private path behind the same interface.
- Subscriptions, plans, invoices, payments, refunds, audit log: built in phases 1 to 3 (`Modules/PlatformFinance`, `platform_*` tables). A request must reuse these, not copy them.
- No ticket, attachment or stored-notification code exists.

## Database (tenant tables use `BelongsToTenant`, `tenant_id` NOT NULL + FK + index)
- `support_tickets`: public_id, number, tenant_id, created_by (user), category (technical|billing|account|feature|other), subject, status (open|in_progress|waiting_restaurant|resolved|closed), priority (low|normal|high|urgent, set by DineFlow), assigned_to (platform user), last_activity_at, closed_at.
- `support_messages`: ticket_id, tenant_id, author_side (restaurant|platform), author_name, body, internal (platform-only note, never shown to the restaurant), created_at. Append-only: this is the complete conversation history.
- `support_attachments`: message_id, tenant_id, private path, original name, mime, size, sha256. jpg, png, webp, pdf, txt; 5 MB; 5 per message. Served only through an authenticated route that checks the tenant.
- `subscription_requests`: public_id, number, tenant_id, requested_by, type (renewal|upgrade|downgrade|custom), plan_id (nullable), interval, details (text, for custom plans), status, decided_by, decided_at, decision_note, invoice_id (set on approval), processed_at.
- `subscription_request_events`: request_id, tenant_id, side, actor, type (submitted|clarification_asked|clarification_answered|approved|rejected|payment_confirmed|processed|withdrawn), body. The full history and the clarification conversation.
- `notifications`: audience (platform|restaurant), tenant_id (null for platform), permission or role needed to see it, kind, title, link, read_at. Written in the same transaction as the event. The restaurant "Notifications" page and the platform bell read from it.

## Subscription request workflow (never auto-activates)
1. Restaurant owner submits a request: status `pending`; platform staff with `requests.view` are notified.
2. Staff review it and can ask for clarification (`clarification`, notifies the restaurant; their reply puts it back to `pending`), reject with a reason, or approve.
3. Approve does **not** change the subscription. It issues an invoice through the existing billing code (renewal or plan change at the plan's price) and sets the request to `awaiting_payment`. A zero-total change still needs an explicit process step.
4. Payment is confirmed with the existing "record payment" action (`payments.record`), which is already audit-logged.
5. Only when the invoice balance is zero can staff press **Process**, which applies the renewal, upgrade, downgrade or custom plan through the existing subscription code and marks the request `completed`. The server refuses Process while any balance remains.
6. Each step notifies the restaurant. Withdrawing is allowed until approval.

## Support ticket workflow
Restaurant owner creates a ticket (category, subject, description, attachments). Both sides reply. DineFlow sets status, priority and assignee. `waiting_restaurant` is set when DineFlow asks a question; a restaurant reply moves it back to `open`. Closed tickets can be reopened by the restaurant within 14 days.

## API
Restaurant (`/dashboard/help/...`, owner only, tenant from the signed-in user): `tickets` (list, create), `tickets/{id}` (thread), `tickets/{id}/messages`, `tickets/{id}/close`, `attachments/{id}`; `subscription` (current plan, price, features, expiry, history), `plans` (active plans), `subscription/requests` (list, create), `subscription/requests/{id}` (detail), `.../messages`, `.../withdraw`; `notifications` (list, mark read).
Platform (`/platform/support/...`): `tickets` (search, status, priority, category, assignee), `tickets/{id}`, `tickets/{id}/reply` (with internal note), `tickets/{id}` PATCH (status, priority, assignee); `requests` (list, detail), `requests/{id}/clarify|approve|reject|process`; `notifications`.

## Permissions (platform)
`support.view`, `support.manage` (reply, status, priority, assign), `requests.view`, `requests.manage` (clarify, approve, reject, process). Payment confirmation stays on `payments.record`. Super admin has all.

## UI
Restaurant: sidebar group **Help & Subscription** with Support (tickets, new ticket, conversation) and Subscription (current plan, pricing, features, expiry, request renewal/upgrade/downgrade/custom, request and payment status, history). Platform: **Support Center** with Tickets and Requests, search and filters, restaurant name and owner contact on every item, conversation, assignment, decision buttons and the linked invoice.

## Isolation and audit
Every restaurant query is tenant-scoped; each endpoint gets a cross-tenant test and a positive owner test. Attachments are never on a public URL. Approve, reject, payment confirmation and Process write `platform_audit_logs`; restaurant actions are recorded in the ticket and request history.
