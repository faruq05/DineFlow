import { useCallback, useEffect, useState } from "react";
import type { OrderStatus, PaymentStatus } from "@dineflow/mocks";
import { api, newKey, store } from "./api";

export interface DinerOrder {
  id: string; number: string; table: string; status: OrderStatus; payment_status: PaymentStatus; placed_at: string;
  eta_minutes: number | null;
  timeline: { status: OrderStatus; at: string }[];
  totals: { subtotal: number; service_charge: number; duty: number; tax: number; total: number };
  items: { name: string; qty: number; unit_price: number; choices: { label: string }[]; note: string | null }[];
}
/** What this phone remembers about an order, so tracking survives a refresh. */
export interface Saved { id: string; track: string; at: number; order?: DinerOrder }

const KEEP_MS = 12 * 60 * 60 * 1000;
const POLL_MS = 5000;
const over = (o?: DinerOrder) => !!o && (o.status === "Cancelled" || (o.status === "Completed" && o.payment_status !== "Unpaid"));

export function useOrders(token: string | null) {
  const key = `dineflow.orders.${token}`;
  const [saved, setSaved] = useState<Saved[]>(() => (token ? store.get<Saved[]>(key, []).filter((s) => Date.now() - s.at < KEEP_MS) : []));
  useEffect(() => { if (token) store.set(key, saved); }, [token, key, saved]);

  const put = useCallback((id: string, order: DinerOrder) => setSaved((list) => list.map((s) => (s.id === id ? { ...s, order } : s))), []);
  const addOrder = useCallback((order: DinerOrder, track: string) =>
    setSaved((list) => [...list.filter((s) => s.id !== order.id), { id: order.id, track, at: Date.now(), order }]), []);

  const open = saved.filter((s) => !over(s.order)).map((s) => `${s.id}:${s.track}`).join(",");
  useEffect(() => {
    if (!token || !open) return;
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

  /** Starts a phone payment. It only counts once the server has confirmed it. */
  const startPayment = useCallback(async (s: { id: string; track: string }) => {
    const r = await api<{ payment: { id: string; amount: number } }>(`/t/${token}/orders/${s.id}/payments`, {
      method: "POST", headers: { "X-Track-Token": s.track, "Idempotency-Key": newKey() },
    });
    return r.payment;
  }, [token]);
  const confirmPayment = useCallback(async (s: { id: string; track: string }, paymentId: string, outcome: "success" | "failure") => {
    const r = await api<{ order: DinerOrder }>(`/t/${token}/orders/${s.id}/payments/${paymentId}/confirm`, {
      method: "POST", headers: { "X-Track-Token": s.track }, body: { outcome },
    });
    put(s.id, r.order);
    return r.order;
  }, [token, put]);

  return { saved, addOrder, startPayment, confirmPayment };
}

export type Orders = ReturnType<typeof useOrders>;
