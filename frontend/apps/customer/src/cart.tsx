import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { MenuItem } from "@dineflow/mocks";

export interface CartLine { key: string; item: MenuItem; qty: number; choices: Record<string, string[]>; note: string; unit: number }

interface CartCtx {
  lines: CartLine[];
  count: number;
  subtotal: number;
  add: (line: Omit<CartLine, "key">) => void;
  setQty: (key: string, qty: number) => void;
  clear: () => void;
  favorites: Set<string>;
  toggleFavorite: (id: string) => void;
}

const Ctx = createContext<CartCtx | null>(null);

export function unitPrice(item: MenuItem, choices: Record<string, string[]>) {
  let p = item.price;
  for (const o of item.options ?? []) for (const c of o.choices) if (choices[o.id]?.includes(c.id)) p += c.price;
  return p;
}

/** One cart shared by the visual menu and the assistant (FUNCTIONAL_FLOWS: assistant and menu share a cart). */
export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [favorites, setFav] = useState<Set<string>>(new Set());

  const add = useCallback((line: Omit<CartLine, "key">) => {
    const key = JSON.stringify([line.item.id, line.choices, line.note]);
    setLines((c) => c.some((l) => l.key === key)
      ? c.map((l) => (l.key === key ? { ...l, qty: l.qty + line.qty } : l))
      : [...c, { ...line, key }]);
  }, []);
  const setQty = useCallback((key: string, qty: number) =>
    setLines((c) => (qty <= 0 ? c.filter((l) => l.key !== key) : c.map((l) => (l.key === key ? { ...l, qty } : l)))), []);
  const clear = useCallback(() => setLines([]), []);
  const toggleFavorite = useCallback((id: string) => setFav((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }), []);

  const value = useMemo<CartCtx>(() => ({
    lines, add, setQty, clear, favorites, toggleFavorite,
    count: lines.reduce((n, l) => n + l.qty, 0),
    subtotal: lines.reduce((n, l) => n + l.qty * l.unit, 0),
  }), [lines, add, setQty, clear, favorites, toggleFavorite]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart(): CartCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCart must be used inside <CartProvider>");
  return v;
}
