import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";

export interface Point { x: number; y: number }

export function clampToViewport(p: Point, size: { w: number; h: number }, view: { w: number; h: number }, gap = 8): Point {
  return {
    x: Math.min(Math.max(gap, p.x), Math.max(gap, view.w - size.w - gap)),
    y: Math.min(Math.max(gap, p.y), Math.max(gap, view.h - size.h - gap)),
  };
}

const viewport = () => ({ w: window.innerWidth, h: window.innerHeight });

function read(key: string): Point | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? v : null;
  } catch {
    return null;
  }
}

/** Drag by pointer or arrow keys; the position stays inside the window and is remembered. */
export function useDraggable(key: string, size: () => { w: number; h: number }, initial: (view: { w: number; h: number }) => Point) {
  const [saved, setSaved] = useState<Point>(() => read(key) ?? initial(viewport()));
  const [, setTick] = useState(0);
  const moved = useRef(false);

  // Clamp on every render, so a smaller window never strands the element off screen.
  const pos = clampToViewport(saved, size(), viewport());

  const move = useCallback((p: Point) => {
    setSaved(p);
    localStorage.setItem(key, JSON.stringify(p));
  }, [key]);

  useEffect(() => {
    const onResize = () => setTick((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function onPointerDown(e: ReactPointerEvent) {
    if (e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    const origin = pos;
    moved.current = false;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if (!moved.current && Math.hypot(dx, dy) < 5) return;
      moved.current = true;
      move(clampToViewport({ x: origin.x + dx, y: origin.y + dy }, size(), viewport()));
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function onKeyDown(e: KeyboardEvent) {
    const steps: Record<string, Point> = { ArrowLeft: { x: -24, y: 0 }, ArrowRight: { x: 24, y: 0 }, ArrowUp: { x: 0, y: -24 }, ArrowDown: { x: 0, y: 24 } };
    const step = steps[e.key];
    if (!step) return;
    e.preventDefault();
    move(clampToViewport({ x: pos.x + step.x, y: pos.y + step.y }, size(), viewport()));
  }

  /** True right after a drag, so the release is not treated as a click. */
  const wasDragged = () => moved.current;

  return { pos, onPointerDown, onKeyDown, wasDragged };
}
