import { useRef, useState, type PointerEvent as RPointerEvent, type MouseEvent as RMouseEvent } from "react";

/**
 * Lets a mouse drag a horizontally scrolling row, as a finger already can. A click that ends a drag is
 * swallowed, so letting go over a button does not press it.
 */
export function useDragScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const st = useRef({ down: false, moved: false, x: 0, left: 0 });
  const [dragging, setDragging] = useState(false);

  const end = () => {
    st.current.down = false;
    setDragging(false);
  };
  const props = {
    onPointerDown: (e: RPointerEvent<T>) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || !ref.current) return;
      st.current = { down: true, moved: false, x: e.clientX, left: ref.current.scrollLeft };
    },
    onPointerMove: (e: RPointerEvent<T>) => {
      const s = st.current;
      const el = ref.current;
      if (!s.down || !el) return;
      const dx = e.clientX - s.x;
      if (!s.moved && Math.abs(dx) > 5) {
        s.moved = true;
        el.setPointerCapture(e.pointerId);
        setDragging(true);
      }
      if (s.moved) el.scrollLeft = s.left - dx;
    },
    onPointerUp: end,
    onPointerCancel: end,
    onClickCapture: (e: RMouseEvent<T>) => {
      if (!st.current.moved) return;
      e.preventDefault();
      e.stopPropagation();
      st.current.moved = false;
    },
  };
  return { ref, props, dragging };
}
