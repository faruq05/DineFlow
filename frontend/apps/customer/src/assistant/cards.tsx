import { priceLabel } from "../parts";
import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Button, Icon, cx, useDragScroll, useToast } from "@dineflow/ui";
import type { MenuItem } from "@dineflow/mocks";
import { FoodVisual } from "../FoodVisual";
import { useCart } from "../cart";
import { useMenu } from "../data";

/** Dish cards in the chat. They read prices and availability from the menu, never from the assistant. */

export function ItemsCard({ title, ids, onOpenItem }: { title: string; ids: string[]; onOpenItem: (i: MenuItem) => void }) {
  const { add } = useCart();
  const { menu } = useMenu();
  const toast = useToast();
  const [added, setAdded] = useState<Set<string>>(new Set());
  const row = useDragScroll<HTMLUListElement>();
  const by = (dir: 1 | -1) => row.ref.current?.scrollBy?.({ left: dir * 176, behavior: "smooth" });
  const items = ids.map((id) => menu.find((m) => m.id === id)).filter((m): m is MenuItem => !!m);
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between px-1">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
        {items.length > 1 && (
          <span className="flex gap-1">
            <Button size="icon" variant="ghost" className="size-7" aria-label={tr("Previous dishes")} onClick={() => by(-1)}><Icon name="chevron" size={14} className="rotate-180" /></Button>
            <Button size="icon" variant="ghost" className="size-7" aria-label={tr("More dishes")} onClick={() => by(1)}><Icon name="chevron" size={14} /></Button>
          </span>
        )}
      </div>
      <ul ref={row.ref} {...row.props} className={cx("no-scrollbar -mx-4 flex scroll-px-4 gap-3 overflow-x-auto px-4 pb-1", row.dragging ? "cursor-grabbing select-none" : "cursor-grab snap-x")}>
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

/** Confirm or cancel a change the assistant proposed. The reply text above already says what it is. */
export function ConfirmCard({ onDecide }: { onDecide: (decision: "confirm" | "cancel") => Promise<string> }) {
  const [state, setState] = useState<"ask" | "busy" | { done: string }>("ask");
  const decide = (d: "confirm" | "cancel") => {
    setState("busy");
    onDecide(d).then((text) => setState({ done: text })).catch(() => setState({ done: tr("Something went wrong. Please try again.") }));
  };
  if (typeof state === "object") return <p role="status" className="df-glass-inner max-w-[92%] rounded-lg px-4 py-3 text-sm">{state.done}</p>;
  return (
    <div className="flex gap-2">
      <Button size="sm" disabled={state === "busy"} onClick={() => decide("confirm")}>{tr("Confirm")}</Button>
      <Button size="sm" variant="outline" disabled={state === "busy"} onClick={() => decide("cancel")}>{tr("Cancel")}</Button>
    </div>
  );
}
