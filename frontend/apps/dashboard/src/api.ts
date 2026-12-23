import type { OptionGroup } from "@dineflow/mocks";
/** Thin client for the staff API. The token is a Sanctum bearer token kept in this browser. */
import { ApiError, createApi } from "@dineflow/api-client";
import { tr } from "@dineflow/i18n";
import type { OrderStatus, PaymentStatus } from "@dineflow/mocks";

const KEY = "dineflow.staff.token";
export const session = {
  get: () => localStorage.getItem(KEY),
  set: (t: string | null) => {
    if (!t) return localStorage.removeItem(KEY);
    sessionStorage.removeItem(ENDED);
    localStorage.setItem(KEY, t);
  },
};

/** Set when a sign-in was ended by the server, until the next sign-in. */
export const ENDED = "dineflow.staff.ended";
export { ApiError, newKey } from "@dineflow/api-client";
const inner = createApi(session.get);
/** The server writes its messages in English; a message with a Bangla entry is shown in Bangla. */
export const api: typeof inner = async (path, init) => {
  try { return await inner(path, init); } catch (e) {
    // The sign-in ran out or was revoked: back to the sign-in screen, which says why.
    if (e instanceof ApiError && e.status === 401 && session.get()) {
      session.set(null);
      sessionStorage.setItem(ENDED, "1");
      window.location.reload();
    }
    throw e instanceof ApiError ? new ApiError(e.status, tr(e.message)) : e;
  }
};

export type { Totals } from "@dineflow/mocks";
import type { DishProgress, DishStatus, Totals } from "@dineflow/mocks";

export interface ApiOrder {
  id: string; number: string; table: string; status: OrderStatus; payment_status: PaymentStatus; placed_at: string;
  totals: Totals;
  customer?: { name: string; phone: string };
  timeline: { status: OrderStatus; at: string }[];
  review: { rating: number; comment: string | null } | null;
  items: { id: number; name: string; qty: number; unit_price: number; choices: { option?: string; label: string }[]; note: string | null; status: DishStatus; progress: DishProgress }[];
}

export interface Table { id: number; name: string; capacity: number | null; area: string | null; is_active: boolean; has_active_qr: boolean; qr_issued_at: string | null }
export interface ServiceRequest { id: number; table_id: number; table: string; type: "call_server" | "bill"; at: string }
export interface Bill { id: string; table_id: number; table: string; opened_at: string; totals: Totals & { due: number }; orders: ApiOrder[] }

export interface Option {
  id: string; label: string; min: number; max: number | null; price_mode: "add" | "base"; enabled: boolean;
  choices: { id: string; label: string; price_minor: number; enabled: boolean }[];
}
export interface Dish {
  id: number; public_id: string; menu_category_id: number; name_en: string; name_bn: string | null; description_en: string | null; description_bn: string | null;
  price_minor: number; emoji: string | null; tags: string[]; options: Option[]; allergens: string[]; allergen_names: string[]; calories: number | null; prep_minutes: number | null;
  is_available: boolean; image_url: string | null;
  ingredients: string[]; spice_level: string | null; dietary: string[]; selling_point: string | null; is_recommended: boolean; popularity: "yes" | "no" | null; allergens_checked: boolean;
  combo_items: { item_id: number; qty: number }[]; allergens_missing: boolean;
}
export interface Category { id: number; name_en: string; name_bn: string | null; is_active: boolean; items: Dish[] }

/** Uploaded photos come back with the API's own host; load them through the same origin. */
export const photo = (url: string | null) => url?.replace(/^https?:\/\/[^/]+(?=\/storage\/)/, "") ?? null;

/** What staff can order right now, in the shape the price helpers use (mirrors the server). */
export const activeOptions = (dish: Dish): OptionGroup[] => dish.options.filter((g) => g.enabled).map((g) => {
  const choices = g.choices.filter((c) => c.enabled).map((c) => ({ id: c.id, label: c.label, price: c.price_minor }));
  return { id: g.id, label: g.label, priceMode: g.price_mode, max: g.max, min: Math.min(g.min, choices.length), choices };
}).filter((g) => g.choices.length > 0);

