import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export interface Dragged { id: string; x: number; y: number; width: number; over: string | null }

/**
 * Drag a card onto a column, with a mouse, pen or finger. Columns are marked `data-drop="{key}"`.
 * A press that does not move is a tap. Fingers drag from the handle, so the page still scrolls.
 */
export function useCardDrag(onDrop: (id: string, column: string) => void, onTap: (id: string) => void) {
  const [drag, setDrag] = useState<Dragged | null>(null);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);

  function press(e: ReactPointerEvent<HTMLElement>, id: string, handle: boolean) {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button[data-action]")) return;
    const card = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-card]")!;
    const box = card.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY };
    const grab = { x: e.clientX - box.left, y: e.clientY - box.top };
    const canDrag = handle || e.pointerType === "mouse";
    let moved = false;
    let dragging = false;
    let at = start;
    let frame = 0;
    const column = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop ?? null;
    const show = () => setDrag({ id, x: at.x - grab.x, y: at.y - grab.y, width: box.width, over: column(at.x, at.y) });
    // Columns are stacked on a phone, so holding a card near an edge scrolls to the next one.
    const scroll = () => {
      const by = at.y < 110 ? -12 : at.y > window.innerHeight - 110 ? 12 : 0;
      if (by) { window.scrollBy(0, by); show(); }
      frame = requestAnimationFrame(scroll);
    };
    const move = (ev: PointerEvent) => {
      at = { x: ev.clientX, y: ev.clientY };
      if (Math.hypot(at.x - start.x, at.y - start.y) > 6) moved = true;
      if (!moved || !canDrag) return;
      if (!dragging) { dragging = true; frame = requestAnimationFrame(scroll); }
      show();
    };
    const end = (ev: PointerEvent) => {
      const target = dragging ? column(ev.clientX, ev.clientY) : null;
      cleanup();
      if (ev.type === "pointercancel") return;
      if (dragging) { if (target) onDrop(id, target); } else if (!moved) onTap(id);
    };
    const cleanup = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setDrag(null);
    };
    stop.current?.();
    stop.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }
  return { drag, press };
}
