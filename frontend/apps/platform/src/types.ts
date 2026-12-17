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
  suspended_at: string | null; suspended_reason: string | null;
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
