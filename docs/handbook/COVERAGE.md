# Handbook coverage checklist (23 Dec 2026)

Both PDFs are first versions written from the running app on the PC (dev). Screenshots come from the seeded demo data, with no passwords shown.

**Verification levels**
- **Seen**: checked by looking at the screenshot in this pass.
- **Labels**: described from the screen's menu label, its route and the design notes. Field-level detail and the exact steps still need a walk-through before the handbook is handed to a customer.

## Restaurant Admin and Staff handbook (`restaurant-handbook.pdf`)
| Screen | Route | Level | Screenshot |
|---|---|---|---|
| Sign in (service terminal, PIN enrol, create workspace) | / | Seen | not in PDF (the same screen is the sign-in page) |
| Overview | /overview | Labels | screens/overview.png |
| Table floor | /tables | Labels | screens/tables.png |
| Take order | /take-order | Labels | screens/take-order.png |
| Kitchen display | /kitchen | Labels | screens/kitchen.png |
| Order tracking | /orders | Labels | screens/orders.png |
| Cashier | /bills | Labels | screens/bills.png |
| Order history | /history | Labels | screens/history.png |
| Cancel and refund | /cancellations | Labels | screens/cancellations.png |
| Menu editor | /menu | Seen | screens/menu.png |
| Offers | /offers | Labels | screens/offers.png |
| Coupons | /coupons | Labels | screens/coupons.png |
| AI Waiter | /ai-waiter | Labels | screens/ai-waiter.png |
| QR management | /qr | Labels | screens/qr.png |
| Settings (restaurant tab) | /settings | Seen | screens/settings.png |
| Settings: customization, payments, staff tabs | /settings | Labels | not captured |
| Daily report | /report | Labels | screens/report.png |
| Reviews | /reviews | Labels | screens/reviews.png |
| Notifications | /alerts | Labels | screens/alerts.png |
| Activity log | /activity | Labels | screens/activity.png |
| Support tickets | /help/support | Labels | screens/help-support.png |
| Subscription | /help/subscription | Labels | screens/help-subscription.png |
| Workflows (set up, staff, menu and QR, AI, ordering, kitchen, billing, reporting, renewal) | — | Labels | — |

Not yet written: separate pages for each Settings tab and the staff/PIN flow with screenshots; the Reviews chart; dialogs and confirmation boxes.

## Platform Admin handbook (`platform-handbook.pdf`)
| Screen | Route | Level | Screenshot |
|---|---|---|---|
| Overview | / | Seen | platform-screens/overview.png |
| Restaurants | /restaurants | Seen | platform-screens/restaurants.png |
| Subscriptions | /subscriptions | Labels | platform-screens/subscriptions.png |
| Plans | /plans | Labels | platform-screens/plans.png |
| Invoices | /invoices | Labels | platform-screens/invoices.png |
| Revenue and expenses | /finance | Labels | platform-screens/finance.png |
| Profit and loss | /profit | Labels | platform-screens/profit.png |
| Shareholders and commissions | /shareholders | Labels | platform-screens/shareholders.png |
| Cash and accounts | /accounts | Labels | platform-screens/accounts.png |
| Usage and costs | /usage | Labels | platform-screens/usage.png |
| Monitoring | /monitoring | Labels | platform-screens/monitoring.png |
| AI management | /ai | Labels | platform-screens/ai.png |
| Messaging | /messaging | Labels | platform-screens/messaging.png |
| Support center | /support | Labels | platform-screens/support.png |
| Staff access | /access | Labels | platform-screens/access.png |
| Settings | /settings | Labels | platform-screens/settings.png |
| Activity log | /activity | Labels | platform-screens/activity.png |
| Workflows (restaurant creation, owner, subscription, renewal, suspension, AI and messaging setup) | — | Labels | — |

Not yet walked through: the owner-invite email, the exact suspension and reactivation buttons, and the confirmation dialogs. Those steps are marked as described from the design notes until they are tested.

## Excluded on purpose
WordPress plugin, Bangla legal pages, and low-priority features dropped from scope (see docs/ROADMAP.md).

## Audit result
- Screens in the app: 20 restaurant routes, 17 platform routes (captured).
- Screens with screenshots in the PDFs: 20 of 20 restaurant screens, 17 of 17 platform screens. The Settings tabs and dialogs are not yet separate sections.
- Level: 3 restaurant and 1 platform screen checked by eye; the rest is described from labels and must be walked through before customer use.
