/** Thin client for the staff API. The token is a Sanctum bearer token kept in this browser. */
import type { MockOrder, OrderStatus, PaymentStatus } from "@dineflow/mocks";

const KEY = "dineflow.staff.token";
export const session = {
  get: () => localStorage.getItem(KEY),
  set: (t: string | null) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY)),
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = session.get();
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const first = data?.errors ? (Object.values(data.errors)[0] as string[])[0] : data?.message;
    throw new ApiError(res.status, (res.status < 500 && first) || "Something went wrong. Please try again.");
  }
  return data as T;
}

export interface ApiOrder {
  id: string; number: string; table: string; status: OrderStatus; payment_status: PaymentStatus; placed_at: string;
  items: { name: string; qty: number; unit_price: number; choices: { label: string }[]; note: string | null }[];
}

/** The board, bills and assistant all read this shape. */
export const toOrder = (o: ApiOrder): MockOrder => ({
  id: o.id, number: o.number, table: o.table, status: o.status, payment: o.payment_status, placedAt: Date.parse(o.placed_at),
  items: o.items.map((i) => ({
    name: i.choices.length ? `${i.name} (${i.choices.map((c) => c.label).join(", ")})` : i.name,
    qty: i.qty, price: i.unit_price, note: i.note ?? undefined,
  })),
});
