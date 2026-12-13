import { priceLabel } from "../parts";
import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Badge, Button, Chip, Icon, Quantity, useToast, type IconName } from "@dineflow/ui";
import { estimateTotals, formatMoney, type MenuItem } from "@dineflow/mocks";
import { FoodVisual } from "../FoodVisual";
import { api } from "../api";
import { useCart } from "../cart";
import { useMenu } from "../data";
import type { Tag } from "./engine";

/** Menu-specific assistant cards. They read prices and availability from the menu, never from the assistant. */

export function ItemsCard({ title, ids, onOpenItem }: { title: string; ids: string[]; onOpenItem: (i: MenuItem) => void }) {
  const { add } = useCart();
  const { menu } = useMenu();
  const toast = useToast();
  const [added, setAdded] = useState<Set<string>>(new Set());
  const items = ids.map((id) => menu.find((m) => m.id === id)).filter((m): m is MenuItem => !!m);
  return (
    <div className="grid gap-2">
      <p className="px-1 text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <ul className="no-scrollbar -mx-4 flex scroll-px-4 snap-x gap-3 overflow-x-auto px-4 pb-1">
        {items.map((it) => {
          const needsChoice = it.options?.some((o) => o.min > 0);
          return (
            <li key={it.id} className="df-glass-inner w-40 shrink-0 snap-start rounded-lg p-2">
              <FoodVisual item={it} size="sm" className="h-20 w-full" />
              <p className="mt-2 line-clamp-1 text-sm font-medium">{it.name}</p>
              <p className="text-xs text-muted tabular-nums">{priceLabel(it)}</p>
              <div className="mt-2 flex gap-1.5">
                <Button size="sm" className="flex-1 px-2" variant={added.has(it.id) ? "soft" : "primary"} aria-label={needsChoice ? tr("Choose options for {0}", it.name) : tr("Add {0} to cart", it.name)}
                  onClick={() => {
                    if (needsChoice) return onOpenItem(it);
                    add({ item: it, qty: 1, choices: {}, note: "" });
                    setAdded((s) => new Set(s).add(it.id));
                    toast(tr("{0} added", it.name));
                  }}>{added.has(it.id) ? <>{tr("Added")}{" "}<Icon name="check" size={14} /></> : needsChoice ? tr("Options") : tr("Add")}</Button>
                <Button size="sm" variant="ghost" className="px-2" onClick={() => onOpenItem(it)} aria-label={tr("Details for {0}", it.name)}>{tr("Info")}</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function FiltersCard({ tags, onApply }: { tags: Tag[]; onApply: (t: Tag[]) => void }) {
  const [sel, setSel] = useState<Tag[]>([]);
  const toast = useToast();
  return (
    <div className="df-glass-inner grid gap-3 rounded-lg p-3">
      <h3 className="text-sm">{tr("Dietary filters")}</h3>
      <div className="flex flex-wrap gap-2" role="group" aria-label={tr("Dietary filters")}>
        {tags.map((t) => <Chip key={t} pressed={sel.includes(t)} onClick={() => setSel((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))}>{tr(t)}</Chip>)}
      </div>
      <Button size="sm" variant="soft" onClick={() => { onApply(sel); toast(sel.length ? tr("Menu filtered") : tr("Filters cleared")); }}>{tr("Apply to menu")}</Button>
    </div>
  );
}

export function CartCard({ onOpenCart }: { onOpenCart: () => void }) {
  const { lines, setQty, subtotal } = useCart();
  if (lines.length === 0) return <p className="df-glass-inner rounded-lg px-4 py-3 text-sm">{tr("Your cart is empty. Ask me for ideas!")}</p>;
  const t = estimateTotals(subtotal);
  return (
    <div className="df-glass-inner grid gap-3 rounded-lg p-3">
      <h3 className="text-sm">{tr("Your cart")}</h3>
      <ul className="grid gap-2">
        {lines.map((l) => (
          <li key={l.key} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm"><span aria-hidden>{l.item.emoji} </span>{l.item.name}</span>
            <Quantity label={l.item.name} value={l.qty} onChange={(n) => setQty(l.key, n)} />
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t border-[var(--df-glass-line)] pt-2 text-sm">
        <span className="text-muted">{tr("Estimated total")}</span><Badge tone="primary" className="text-sm tabular-nums">{formatMoney(t.total)}</Badge>
      </div>
      <Button size="sm" onClick={onOpenCart}>{tr("Review and order")}</Button>
    </div>
  );
}

export function ActionsCard({ actions }: { actions: { id: "call-waiter" | "request-bill"; label: string; icon: IconName }[] }) {
  const toast = useToast();
  const { token } = useMenu();
  const send = (id: "call-waiter" | "request-bill") => {
    if (!token) return toast(tr("Scan a table QR to reach the staff"));
    api(`/t/${token}/requests`, { method: "POST", body: { type: id === "call-waiter" ? "call_server" : "bill" } })
      .then(() => toast(id === "call-waiter" ? tr("A server is coming over") : tr("The bill is on its way")), (e: Error) => toast(e.message));
  };
  return (
    <div className="df-glass-inner grid gap-2 rounded-lg p-3">
      {actions.map((a) => (
        <Button key={a.id} variant="soft" block onClick={() => send(a.id)}><Icon name={a.icon} size={18} />{tr(a.label)}</Button>
      ))}
    </div>
  );
}
