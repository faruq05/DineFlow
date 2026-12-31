/** Shapes returned by /api/v1/platform. Money is in minor units, per restaurant currency. */
export type Flag =
  | { kind: "inactive"; days: number | null }
  | { kind: "orders_dropped"; last_7: number; previous_7: number }
  | { kind: "high_cancellations"; cancelled: number; placed: number }
  | { kind: "ai_errors"; failed: number; requests: number }
  | { kind: "low_rating"; average: number; reviews: number };

export interface Period {
  orders: number; sales: number; cancelled: number; average_order: number; previous_orders: number; trend_percent: number | null;
  reviews: number; rating: number | null; ai_requests: number; ai_failed: number;
}

export interface Restaurant {
  id: string; name: string; slug: string; currency: string; status: "active" | "suspended"; created_at: string;
  staff: number; tables: number; menu_items: number; orders: number; last_order_at: string | null;
  period: Period; flags: Flag[];
}

export interface Day { date: string; orders: number; sales: number }

export interface Rules {
  inactive_days: number; drop_min_orders: number; drop_below_percent: number; cancel_min_orders: number; cancel_at_percent: number;
  ai_min_requests: number; ai_fail_at_percent: number; rating_min_reviews: number; rating_below: number;
}

export interface Overview {
  finance: Finance | null;
  period_days: number; timezone: string;
  restaurants: { total: number; active: number; suspended: number; new_in_period: number; inactive: number; never_ordered: number };
  orders: { in_period: number; previous_period: number; today: number; cancelled_in_period: number };
  sales: { currency: string; restaurants: number; in_period: number; previous_period: number; today: number; average_order: number }[];
  reviews: { count: number; average: number | null };
  ai: { requests: number; failed: number; tokens_in: number; tokens_out: number; avg_latency_ms: number | null };
  daily: { date: string; orders: number; sales: Record<string, number> }[];
  ranking: { id: string; name: string; currency: string; orders: number; sales: number; trend_percent: number | null }[];
  attention: (Flag & { restaurant: { id: string; name: string } })[];
  rules: Rules;
  unavailable: string[];
}

export interface LogRow { id: number; at: string; actor: string; action: string; restaurant: string | null; meta: Record<string, unknown> | null }

export interface Detail extends Restaurant {
  timezone: string; locale: string; profile: Record<string, string | null>;
  suspended_at: string | null; suspended_reason: string | null; online_payments_enabled: boolean; otp_enabled: boolean;
  owners: { name: string; email: string }[];
  staff_by_role: { owner: number; waiter: number; kitchen: number };
  items_available: number; tables_with_qr: number; sales_all: number;
  orders_by_status: Record<string, number>;
  daily: Day[]; peak_hours: { hour: number; orders: number }[];
  top_dishes: { name: string; qty: number; revenue: number }[];
  collected: { cash: number; card: number; online: number; refunded: number };
  ai: { requests: number; failed: number; ok: number; tokens_in: number; tokens_out: number; latency_ms: number };
  recent_actions: LogRow[]; rules: Rules; unavailable: string[];
}

export interface PermissionGroup { group: string; items: { key: string; label: string }[] }
export interface RoleRow { id: number; name: string; description: string | null; is_system: boolean; permissions: string[]; staff: number }
export interface AdminRow { id: number; name: string; email: string; role_id: number; role: string | null; disabled: boolean; created_at: string | null }
export interface Me { name: string; email: string; role: string | null; permissions: string[] }

export type Interval = "month" | "quarter" | "year";
export interface PlanRow { id: number; code: string; name: string; description: string | null; is_active: boolean; sort: number; features: string[]; prices: Partial<Record<Interval, number>>; limits: Record<string, number | null>; subscribers: number }
export interface PlanCatalog { limits: Record<string, string>; features: Record<string, string>; intervals: Interval[]; currency: string }
export interface SubscriptionRow {
  id: number; restaurant: string | null; restaurant_id: string | null; plan_id: number; plan: string; interval: Interval; status: string;
  list_price_minor: number; discount_percent: number; custom_price_minor: number | null; price_minor: number; monthly_minor: number; currency: string;
  started_at: string; period_start: string; period_end: string; cancel_at_period_end: boolean; canceled_at: string | null; cancel_reason: string | null;
}
export interface InvoiceRow {
  id: string; number: string; restaurant: string; restaurant_id: string; kind: string; status: string; overdue: boolean; currency: string;
  total_minor: number; paid_minor: number; refunded_minor: number; balance_minor: number; issued_at: string; due_at: string;
}
export interface InvoiceDetail extends InvoiceRow {
  lines: { description: string; qty: number; unit_minor: number; total_minor: number }[];
  customer: { restaurant: string | null; owner: string | null; email: string | null };
  subtotal_minor: number; discount_minor: number; tax_minor: number; period_start: string | null; period_end: string | null;
  paid_at: string | null; voided_at: string | null; void_reason: string | null; created_by: string | null;
  payments: { id: string; amount_minor: number; refunded_minor: number; method: string; reference: string | null; received_at: string; recorded_by: string | null; is_test: boolean }[];
  refunds: { amount_minor: number; reason: string; refunded_at: string; recorded_by: string | null }[];
}
export interface PaymentRow { id: string; invoice: string; invoice_id: string; restaurant: string; restaurant_id: string; amount_minor: number; currency: string; refunded_minor: number; method: string; reference: string | null; received_at: string; recorded_by: string | null; is_test: boolean }
export interface RestaurantBilling {
  subscription: SubscriptionRow | null; currency: string;
  events: { type: string; detail: Record<string, unknown> | null; actor: string | null; at: string }[];
  invoices: { id: string; number: string; kind: string; status: string; total_minor: number; balance_minor: number; issued_at: string; due_at: string }[];
  totals: { collected_minor: number; outstanding_minor: number };
}
export interface Finance {
  currency: string; period_days: number;
  subscriptions: { active: number; trialing: number; past_due: number; restaurants_without: number };
  mrr_minor: number; arr_minor: number; collected_in_period_minor: number; collected_total_minor: number; outstanding_minor: number; overdue_minor: number;
  expenses_minor: number | null; net_profit_minor: number | null; books_set_up: boolean;
  upcoming_renewals: { restaurant: string; restaurant_id: string; plan: string; interval: Interval; price_minor: number; period_end: string; ending: boolean }[];
  overdue_invoices: { id: string; number: string; restaurant: string; restaurant_id: string; total_minor: number; due_at: string }[];
  recent_payments: { id: string; amount_minor: number; method: string; at: string; invoice: string; restaurant: string }[];
  recent_registrations: { name: string; id: string; at: string; subscribed: boolean }[];
}

export interface Account { id: number; name: string; type: "cash" | "bank" | "mfs"; currency: string; opening_balance_minor: number; balance_minor: number; active: boolean }
export interface AccountTx { kind: string; label: string; amount_minor: number; at: string; reference: string | null; balance_minor: number }
export interface Category { id: number; type: "revenue" | "expense"; kind: "direct" | "operating" | null; name: string; built_in: boolean; active: boolean }
export interface Expense {
  id: number; category_id: number; category: string; kind: "direct" | "operating" | null; vendor: string | null; description: string; amount_minor: number; currency: string;
  incurred_on: string; status: "unpaid" | "paid" | "void"; paid_on: string | null; account_id: number | null; account: string | null; reference: string | null;
  has_attachment: boolean; attachment_name: string | null; recurring: boolean; void_reason: string | null; created_by: string | null;
}
export interface Recurring { id: number; category_id: number; category: string; vendor: string | null; description: string; amount_minor: number; interval: Interval; next_due_on: string; active: boolean }
export interface Income { id: number; category_id: number; category: string; account: string; description: string; amount_minor: number; received_on: string; status: "posted" | "void"; void_reason: string | null; created_by: string | null }
export interface Revenue {
  from: string; to: string; currency: string;
  categories: { category_id: number; category: string; invoiced_minor: number; collected_minor: number; other_income_minor: number; earned_minor: number }[];
  totals: { invoiced_minor: number; collected_minor: number; other_income_minor: number };
}
export interface Transfer { id: number; from: string; to: string; amount_minor: number; date: string; note: string | null; by: string | null }
