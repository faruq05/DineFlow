import type { Totals } from "@dineflow/mocks";
import { useCallback, useEffect, useState } from "react";
import type { DishProgress, DishStatus, OrderStatus, PaymentStatus } from "@dineflow/mocks";
import { api, newKey, store } from "./api";

export interface DinerOrder {
  id: string; number: string; table: string; status: OrderStatus; payment_status: PaymentStatus; placed_at: string;
  eta_minutes: number | null;
  timeline: { status: OrderStatus; at: string }[];
  totals: Totals;
  review?: { rating: number; comment: string | null } | null;
  items: { name: string; qty: number; unit_price: number; choices: { label: string }[]; note: string | null; status: DishStatus; progress: DishProgress }[];
}
/** Everything the table ordered at one sitting. */
export interface TableBill { orders: DinerOrder[]; totals: Totals; due: number; can_pay: boolean }
/** What this phone remembers about an order, so tracking survives a refresh. */
export interface Saved { id: string; track: string; at: number; order?: DinerOrder }

const KEEP_MS = 12 * 60 * 60 * 1000;
const POLL_MS = 5000;
const over = (o?: DinerOrder) => !!o && (o.status === "Cancelled" || (o.status === "Completed" && o.payment_status !== "Unpaid"));

export function useOrders(token: string) {
  const key = `dineflow.orders.${token}`;
  const [saved, setSaved] = useState<Saved[]>(() => store.get<Saved[]>(key, []).filter((s) => Date.now() - s.at < KEEP_MS));
  useEffect(() => { store.set(key, saved); }, [key, saved]);

  const put = useCallback((id: string, order: DinerOrder) => setSaved((list) => list.map((s) => (s.id === id ? { ...s, order } : s))), []);
  const addOrder = useCallback((order: DinerOrder, track: string) =>
    setSaved((list) => [...list.filter((s) => s.id !== order.id), { id: order.id, track, at: Date.now(), order }]), []);

  const open = saved.filter((s) => !over(s.order)).map((s) => `${s.id}:${s.track}`).join(",");
  useEffect(() => {
    if (!open) return;
    const poll = () => {
      for (const pair of open.split(",")) {
        const [id, track] = pair.split(":") as [string, string];
        api<{ order: DinerOrder }>(`/t/${token}/orders/${id}`, { headers: { "X-Track-Token": track } })
          .then((r) => put(id, r.order))
          .catch(() => {}); // a missed poll is retried on the next tick
      }
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => clearInterval(timer);
  }, [token, open, put]);

  /** Pays everything the table owes. It only counts once the server has confirmed it. */
  const startPayment = useCallback(async (s: { id: string; track: string }) => {
    const r = await api<{ payment: { id: string; amount: number }; redirect_url: string | null }>(`/t/${token}/orders/${s.id}/payments`, {
      method: "POST", headers: { "X-Track-Token": s.track, "Idempotency-Key": newKey() },
    });
    // A real provider takes the guest to its own page; the server checks the money when it sends them back.
    if (r.redirect_url) window.location.assign(r.redirect_url);
    return r.redirect_url ? null : r.payment;
  }, [token]);
  const confirmPayment = useCallback(async (s: { id: string; track: string }, paymentId: string, outcome: "success" | "failure") => {
    const r = await api<{ order: DinerOrder }>(`/t/${token}/orders/${s.id}/payments/${paymentId}/confirm`, {
      method: "POST", headers: { "X-Track-Token": s.track }, body: { outcome },
    });
    put(s.id, r.order);
    return r.order;
  }, [token, put]);

  const loadBill = useCallback(async (s: { id: string; track: string }) =>
    (await api<{ bill: TableBill }>(`/t/${token}/orders/${s.id}/bill`, { headers: { "X-Track-Token": s.track } })).bill, [token]);

  const submitReview = useCallback(async (s: { id: string; track: string }, rating: number, comment: string) => {
    const r = await api<{ order: DinerOrder }>(`/t/${token}/orders/${s.id}/review`, {
      method: "POST", headers: { "X-Track-Token": s.track }, body: { rating, comment: comment || null },
    });
    put(s.id, r.order);
  }, [token, put]);

  /** Emails the settled receipt once. The address is sent to the server only and not kept there. */
  const emailReceipt = useCallback(async (s: { id: string; track: string }, email: string) => {
    await api<{ ok: true }>(`/t/${token}/orders/${s.id}/receipt`, {
      method: "POST", headers: { "X-Track-Token": s.track }, body: { email },
    });
  }, [token]);

  return { saved, addOrder, loadBill, startPayment, confirmPayment, submitReview, emailReceipt };
}

/** Served meals from this phone that nobody has rated yet, newest first. */
export const reviewable = (saved: Saved[]) => saved.filter((s) => (s.order?.status === "Served" || s.order?.status === "Completed") && !s.order.review).reverse();

export type Orders = ReturnType<typeof useOrders>;
