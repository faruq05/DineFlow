import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { estimateTotals, type MenuItem } from "@dineflow/mocks";
import { useToast } from "@dineflow/ui";
import { api, newKey, store } from "./api";
import { useMenu } from "./data";

export interface CartLine {
  key: string; item: MenuItem; qty: number; choices: Record<string, string[]>; note: string; unit: number;
  labels: string[];
  /** Name of the diner who added it, when the cart is shared. */
  by: string | null;
  mine: boolean;
  available: boolean;
}
export interface NewLine { item: MenuItem; qty: number; choices: Record<string, string[]>; note: string }
export interface Totals { subtotal: number; service: number; duty: number; tax: number; total: number }

interface CartCtx {
  lines: CartLine[];
  count: number;
  subtotal: number;
  totals: Totals;
  /** How many phones have added to this table's cart. */
  diners: number;
  shared: boolean;
  dinerName: string;
  setDinerName: (name: string) => void;
  add: (line: NewLine) => void;
  setQty: (key: string, qty: number) => void;
  refresh: () => void;
  clear: () => void;
  favorites: Set<string>;
  toggleFavorite: (id: string) => void;
}

const Ctx = createContext<CartCtx | null>(null);
const POLL_MS = 4000;

export function unitPrice(item: MenuItem, choices: Record<string, string[]>) {
  let p = item.price;
  for (const o of item.options ?? []) for (const c of o.choices) if (choices[o.id]?.includes(c.id)) p += c.price;
  return p;
}

const labelsFor = (item: MenuItem, choices: Record<string, string[]>) =>
  (item.options ?? []).flatMap((o) => o.choices.filter((c) => choices[o.id]?.includes(c.id)).map((c) => c.label));

function dinerKey(): string {
  let key = store.get<string>("dineflow.diner", "");
  if (!/^[a-f0-9]{32}$/.test(key)) store.set("dineflow.diner", (key = newKey()));
  return key;
}

interface ApiCart {
  lines: { id: string; item_id: string; name: string; qty: number; unit_price: number; available: boolean; choices: Record<string, string[]>; labels: string[]; note: string | null; by: string | null; mine: boolean }[];
  diners: number;
  totals: { subtotal: number; service_charge: number; duty: number; tax: number; total: number };
}

/**
 * One cart for the menu, the assistant and (at a real table) everyone who scanned the QR.
 * With a table token the server holds it; the demo preview keeps it in memory.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { token, menu } = useMenu();
  const toast = useToast();
  const [local, setLocal] = useState<CartLine[]>([]);
  const [remote, setRemote] = useState<ApiCart | null>(null);
  const [favorites, setFav] = useState<Set<string>>(() => new Set(store.get<string[]>("dineflow.favorites", [])));
  const [dinerName, setName] = useState(() => store.get("dineflow.name", ""));
  const headers = useMemo(() => ({ "X-Diner-Key": dinerKey() }), []);
  // Ignore a slow poll that would overwrite a newer change.
  const version = useRef(0);

  const send = useCallback((path: string, init: { method?: string; body?: unknown } = {}) => {
    const mine = ++version.current;
    return api<ApiCart>(`/t/${token}/cart${path}`, { ...init, headers }).then((r) => { if (mine === version.current) setRemote(r); });
  }, [token, headers]);

  const refresh = useCallback(() => { if (token) send("").catch(() => {}); }, [token, send]);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const add = useCallback((line: NewLine) => {
    if (token) {
      send("", { method: "POST", body: { item_id: line.item.id, qty: line.qty, choices: line.choices, note: line.note || null, name: dinerName.trim() || null } })
        .catch((e: Error) => toast(e.message));
      return;
    }
    const key = JSON.stringify([line.item.id, line.choices, line.note]);
    setLocal((c) => c.some((l) => l.key === key)
      ? c.map((l) => (l.key === key ? { ...l, qty: l.qty + line.qty } : l))
      : [...c, { ...line, key, unit: unitPrice(line.item, line.choices), labels: labelsFor(line.item, line.choices), by: null, mine: true, available: true }]);
  }, [token, send, dinerName, toast]);

  const setQty = useCallback((key: string, qty: number) => {
    if (token) {
      // Show the tap at once; the server answer corrects it.
      setRemote((r) => r && { ...r, lines: qty <= 0 ? r.lines.filter((l) => l.id !== key) : r.lines.map((l) => (l.id === key ? { ...l, qty } : l)) });
      send(`/${key}`, { method: "PATCH", body: { qty: Math.max(0, Math.min(20, qty)) } }).catch((e: Error) => { toast(e.message); refresh(); });
      return;
    }
    setLocal((c) => (qty <= 0 ? c.filter((l) => l.key !== key) : c.map((l) => (l.key === key ? { ...l, qty } : l))));
  }, [token, send, refresh, toast]);

  const clear = useCallback(() => { setLocal([]); refresh(); }, [refresh]);
  const toggleFavorite = useCallback((id: string) => setFav((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    store.set("dineflow.favorites", [...n]);
    return n;
  }), []);
  const setDinerName = useCallback((name: string) => { setName(name); store.set("dineflow.name", name); }, []);

  const lines = useMemo<CartLine[]>(() => {
    if (!token) return local;
    return (remote?.lines ?? []).map((l) => ({
      key: l.id,
      item: menu.find((m) => m.id === l.item_id) ?? { id: l.item_id, category: "", name: l.name, description: "", price: l.unit_price, tags: [], emoji: "🍽️", available: false },
      qty: l.qty, choices: l.choices, note: l.note ?? "", unit: l.unit_price, labels: l.labels, by: l.by, mine: l.mine, available: l.available,
    }));
  }, [token, local, remote, menu]);

  const value = useMemo<CartCtx>(() => {
    const subtotal = lines.reduce((n, l) => n + (l.available ? l.qty * l.unit : 0), 0);
    const t = remote?.totals;
    return {
      lines, subtotal, add, setQty, refresh, clear, favorites, toggleFavorite, dinerName, setDinerName,
      count: lines.reduce((n, l) => n + l.qty, 0),
      totals: t && t.subtotal === subtotal ? { subtotal, service: t.service_charge, duty: t.duty, tax: t.tax, total: t.total } : estimateTotals(subtotal),
      diners: remote?.diners ?? 1,
      shared: !!token,
    };
  }, [lines, remote, token, add, setQty, refresh, clear, favorites, toggleFavorite, dinerName, setDinerName]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCart must be used inside <CartProvider>");
  return v;
}
