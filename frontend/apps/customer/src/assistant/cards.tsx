import { priceLabel } from "../parts";
import { tr } from "@dineflow/i18n";
import { useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Button, Icon, useToast } from "@dineflow/ui";
import type { MenuItem } from "@dineflow/mocks";
import { FoodVisual } from "../FoodVisual";
import { useCart } from "../cart";
import { useMenu } from "../data";

/**
 * Lets a mouse drag the row sideways, as a finger does on a phone. Touch already scrolls natively.
 * A drag does not count as a click, so releasing over a button after dragging adds nothing.
 */
function useMouseDragScroll() {
  const el = useRef<HTMLUListElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLUListElement>) => {
    if (e.pointerType !== "mouse" || !el.current) return;
    drag.current = { x: e.clientX, left: el.current.scrollLeft, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLUListElement>) => {
    const d = drag.current;
    if (!d || !el.current) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 5) return;
    d.moved = true;
    el.current.scrollLeft = d.left - dx;
  };
  const end = () => { if (drag.current) window.setTimeout(() => { drag.current = null; }, 0); };
  const onClickCapture = (e: ReactMouseEvent) => {
    if (drag.current?.moved) { e.preventDefault(); e.stopPropagation(); }
  };
  return { el, handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerLeave: end, onClickCapture } };
}

/** Dish cards in the chat. They read prices and availability from the menu, never from the assistant. */

export function ItemsCard({ title, ids, onOpenItem }: { title: string; ids: string[]; onOpenItem: (i: MenuItem) => void }) {
  const { add } = useCart();
  const { menu } = useMenu();
  const toast = useToast();
  const [added, setAdded] = useState<Set<string>>(new Set());
  const items = ids.map((id) => menu.find((m) => m.id === id)).filter((m): m is MenuItem => !!m);
  const row = useMouseDragScroll();
  return (
    <div className="grid gap-2">
      <p className="px-1 text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <ul ref={row.el} {...row.handlers} className="-mx-4 flex cursor-grab scroll-px-4 snap-x gap-3 overflow-x-auto px-4 pb-2 select-none active:cursor-grabbing">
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
