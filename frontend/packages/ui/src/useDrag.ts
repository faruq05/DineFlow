import { useCallback, useRef, type PointerEvent as RPointerEvent } from "react";

export interface Pos { x: number; y: number }

/** Clamp a box of `size` inside the viewport with a small margin. */
export function clampPos(p: Pos, size: { w: number; h: number }, margin = 8): Pos {
  const maxX = Math.max(margin, window.innerWidth - size.w - margin);
  const maxY = Math.max(margin, window.innerHeight - size.h - margin);
  return { x: Math.min(Math.max(margin, p.x), maxX), y: Math.min(Math.max(margin, p.y), maxY) };
}

/**
 * Pointer-based dragging (mouse, touch, pen). `onTap` fires if the pointer moved < 5px,
 * so the same element can be both a draggable handle and a button.
 */
export function useDrag({ get, set, size, onTap }: { get: () => Pos; set: (p: Pos) => void; size: () => { w: number; h: number }; onTap?: () => void }) {
  const st = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  const onPointerDown = useCallback((e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const p = get();
    st.current = { sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }, [get]);

  const onPointerMove = useCallback((e: RPointerEvent<HTMLElement>) => {
    const s = st.current;
    if (!s) return;
    const dx = e.clientX - s.sx, dy = e.clientY - s.sy;
    if (!s.moved && Math.hypot(dx, dy) < 5) return;
    s.moved = true;
    set(clampPos({ x: s.ox + dx, y: s.oy + dy }, size()));
  }, [set, size]);

  const onPointerUp = useCallback((e: RPointerEvent<HTMLElement>) => {
    const s = st.current;
    st.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (s && !s.moved) onTap?.();
  }, [onTap]);

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp };
}
