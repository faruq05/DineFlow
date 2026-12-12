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

export async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const token = session.get();
  const form = init.body instanceof FormData;
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? "GET",
    headers: {
      Accept: "application/json",
      ...(init.body && !form ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
    body: form ? (init.body as FormData) : init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const first = data?.errors ? (Object.values(data.errors)[0] as string[])[0] : data?.message;
    throw new ApiError(res.status, res.status === 429 ? "Too many tries. Please wait a moment." : (res.status < 500 && first) || "Something went wrong. Please try again.");
  }
  return data as T;
}

/** Random hex for Idempotency-Key. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export interface Totals { subtotal: number; service_charge: number; duty: number; tax: number; total: number }

export interface ApiOrder {
  id: string; number: string; table: string; status: OrderStatus; payment_status: PaymentStatus; placed_at: string;
  totals: Totals;
  customer?: { name: string; phone: string };
  items: { name: string; qty: number; unit_price: number; choices: { label: string }[]; note: string | null }[];
}

/** The assistant reads this shape. */
export const toOrder = (o: ApiOrder): MockOrder => ({
  id: o.id, number: o.number, table: o.table, status: o.status, payment: o.payment_status, placedAt: Date.parse(o.placed_at),
  items: o.items.map((i) => ({
    name: i.choices.length ? `${i.name} (${i.choices.map((c) => c.label).join(", ")})` : i.name,
    qty: i.qty, price: i.unit_price, note: i.note ?? undefined,
  })),
});

export interface Table { id: number; name: string; capacity: number | null; area: string | null; is_active: boolean; has_active_qr: boolean; qr_issued_at: string | null }
export interface ServiceRequest { id: number; table_id: number; table: string; type: "call_server" | "bill"; at: string }
export interface Bill { id: string; table_id: number; table: string; opened_at: string; totals: Totals & { due: number }; orders: ApiOrder[] }

export interface Option { id: string; label: string; required: boolean; choices: { id: string; label: string; price_minor: number }[] }
export interface Dish {
  id: number; public_id: string; menu_category_id: number; name_en: string; name_bn: string | null; description_en: string | null;
  price_minor: number; emoji: string | null; tags: string[]; options: Option[]; calories: number | null; prep_minutes: number | null;
  is_available: boolean; image_url: string | null;
}
export interface Category { id: number; name_en: string; is_active: boolean; items: Dish[] }

/** Uploaded photos come back with the API's own host; load them through the same origin. */
export const photo = (url: string | null) => url?.replace(/^https?:\/\/[^/]+(?=\/storage\/)/, "") ?? null;
