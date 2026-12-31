import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode, type RefObject } from "react";
import { cx } from "./ui";

/** Motion is a layer on top: the page is complete without it, and it is off for people who ask for less motion. */
export const calm = () => typeof window === "undefined" || !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const hasMouse = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** True once the element has come into view (or, with `live`, while it is in view). */
export function useInView<T extends HTMLElement>(ref: RefObject<T | null>, { live = false, margin = "0px 0px -12% 0px" } = {}): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setSeen(true);
    const io = new IntersectionObserver(([e]) => {
      if (!e) return;
      if (live) setSeen(e.isIntersecting);
      else if (e.isIntersecting || e.boundingClientRect.top < 0) { setSeen(true); io.disconnect(); }
    }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, live, margin]);
  return seen;
}

type Kind = "up" | "left" | "right" | "zoom" | "mask" | "wipe" | "fade";
export function Reveal({ as: Tag = "div", kind = "up", delay = 0, className, children, style }: { as?: ElementType; kind?: Kind; delay?: number; className?: string; children: ReactNode; style?: CSSProperties }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref);
  return <Tag ref={ref} data-reveal={kind} className={cx(seen && "in", className)} style={{ ...style, "--delay": `${delay}ms` } as CSSProperties}>{children}</Tag>;
}

/** A heading whose words rise one after another. Screen readers get the plain sentence. */
export function Words({ as: Tag = "h2", text, className }: { as?: ElementType; text: string; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref);
  let i = 0;
  return (
    <Tag ref={ref} className={className}>
      <span className="sr-only">{text.replace(/\n/g, " ")}</span>
      <span aria-hidden className={cx("words", seen && "in")}>
        {text.split("\n").map((line, n) => (
          <span key={n} className="block">
            {line.split(" ").map((w, k) => <span key={k} className="word"><span style={{ "--i": i++ } as CSSProperties}>{w}</span>{"\u00a0"}</span>)}
          </span>
        ))}
      </span>
    </Tag>
  );
}

/**
 * Writes the pointer position into CSS variables on one section, eased a little each frame. Everything that follows the
 * mouse (glow, depth, tilt) reads those variables, so a section costs one listener. Touch screens never start it.
 */
export function usePointer<T extends HTMLElement>(ref: RefObject<T | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || calm() || !hasMouse()) return;
    let frame = 0;
    let to = { x: 0, y: 0, w: 1, h: 1 };
    const at = { x: 0, y: 0, mx: 0, my: 0 };
    let on = false;
    const step = () => {
      const mx = on ? (to.x / to.w) * 2 - 1 : 0;
      const my = on ? (to.y / to.h) * 2 - 1 : 0;
      at.x += (to.x - at.x) * 0.12; at.y += (to.y - at.y) * 0.12;
      at.mx += (mx - at.mx) * 0.08; at.my += (my - at.my) * 0.08;
      el.style.setProperty("--gx", `${at.x.toFixed(1)}px`); el.style.setProperty("--gy", `${at.y.toFixed(1)}px`);
      el.style.setProperty("--mx", at.mx.toFixed(4)); el.style.setProperty("--my", at.my.toFixed(4));
      const still = Math.abs(mx - at.mx) + Math.abs(my - at.my) < 0.002 && Math.abs(to.x - at.x) + Math.abs(to.y - at.y) < 0.5;
      frame = still ? 0 : requestAnimationFrame(step);
    };
    const run = () => { if (!frame) frame = requestAnimationFrame(step); };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      to = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
      if (!on) { on = true; at.x = to.x; at.y = to.y; el.classList.add("pointer-on"); }
      run();
    };
    const leave = () => { on = false; el.classList.remove("pointer-on"); run(); };
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerleave", leave);
    return () => { cancelAnimationFrame(frame); el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, [ref]);
}

/** A block whose content can follow the mouse. */
export function PointerArea({ as: Tag = "div", glow = false, className, children, ...rest }: { as?: ElementType; glow?: boolean; className?: string; children: ReactNode; id?: string; "aria-label"?: string }) {
  const ref = useRef<HTMLElement>(null);
  usePointer(ref);
  return <Tag ref={ref} className={className} {...rest}>{glow && <span aria-hidden className="glow" />}{children}</Tag>;
}

/** Runs `fn` at most once per frame while the page scrolls or resizes. */
function onScroll(fn: () => void): () => void {
  let frame = 0;
  const ask = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; fn(); }); };
  fn();
  window.addEventListener("scroll", ask, { passive: true });
  window.addEventListener("resize", ask);
  return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", ask); window.removeEventListener("resize", ask); };
}

/** Moves its content at a different speed from the page. `depth` is the travel in px; `scale` hides the edges of a photo. */
export function Parallax({ depth = 40, scale = 1, className, children }: { depth?: number; scale?: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calm()) return;
    const frame = el.parentElement ?? el; // measured on the parent: this element itself moves
    return onScroll(() => {
      const r = frame.getBoundingClientRect();
      const h = window.innerHeight;
      if (r.bottom < -100 || r.top > h + 100) return;
      el.style.setProperty("--p", (((r.top + r.height / 2 - h / 2) / (h / 2 + r.height / 2)) * -1).toFixed(4));
    });
  }, []);
  return <div ref={ref} className={cx("parallax", className)} style={{ "--d": depth, "--s": scale } as CSSProperties}>{children}</div>;
}

/** How far the screen has travelled through an element, 0 to 1. */
export function useProgress<T extends HTMLElement>(ref: RefObject<T | null>, onChange: (p: number) => void) {
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; });
  useEffect(() => onScroll(() => {
    const r = ref.current?.getBoundingClientRect();
    if (r) latest.current(Math.min(1, Math.max(0, (window.innerHeight * 0.72 - r.top) / (r.height || 1))));
  }), [ref]);
}

/** The thin line under the header that fills as the page is read. */
export function ScrollLine() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => onScroll(() => {
    const room = document.documentElement.scrollHeight - window.innerHeight;
    if (ref.current) ref.current.style.transform = `scaleX(${room > 0 ? Math.min(1, window.scrollY / room) : 0})`;
  }), []);
  return <span ref={ref} aria-hidden className="absolute inset-x-0 -bottom-px h-0.5 origin-left scale-x-0 bg-gradient-to-r from-ember to-amber" />;
}

/** Leans a main button a few pixels towards the mouse. */
export function Magnetic({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calm() || !hasMouse()) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.transform = `translate3d(${((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1)}px, ${((e.clientY - r.top - r.height / 2) * 0.28).toFixed(1)}px, 0)`;
    };
    const leave = () => { el.style.transform = ""; };
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, []);
  return <span ref={ref} className={cx("inline-block transition-transform duration-300 ease-out", className)}>{children}</span>;
}

/** Steps through `count` items every `ms` while `on`, until the visitor picks one. */
export function useCarousel(count: number, ms: number, on: boolean): [number, (n: number) => void] {
  const [i, setI] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!on || held || calm()) return;
    const t = setInterval(() => setI((n) => (n + 1) % count), ms);
    return () => clearInterval(t);
  }, [count, ms, on, held]);
  return [i, (n) => { setHeld(true); setI(n); }];
}
