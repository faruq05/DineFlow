import type { AnchorHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { Magnetic, Reveal, Words } from "./motion";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const PATHS = {
  arrow: "M5 12h14M13 6l6 6-6 6", back: "M19 12H5M11 6l-6 6 6 6", down: "M6 9l6 6 6-6", check: "M5 12.500l4.500 4.500L19 7", plus: "M12 5v14M5 12h14", minus: "M5 12h14", close: "M6 6l12 12M18 6L6 18", menu: "M4 8h16M4 16h16",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18v2M18 18h2v2h-2z", book: "M12 6c-2-1.500-5-2-8-2v14c3 0 6 .5 8 2 2-1.500 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14", spark: "M12 3l1.900 5.100L19 10l-5.100 1.900L12 17l-1.900-5.100L5 10l5.100-1.900zM19 16l.8 2.200L22 19l-2.200.8L19 22l-.8-2.200L16 19l2.200-.8z",
  cart: "M4 5h2l2 10h9l2-7H7M9 19.500h.01M16 19.500h.01", shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4", send: "M21 4L3 11l7 3 3 7z", pot: "M5 11h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM3 11h18M9 7c0-1.500 1-1.500 1-3M14 7c0-1.500 1-1.500 1-3", bell: "M4 17h16M6 17a6 6 0 0 1 12 0M12 11V9M10.500 9h3",
  bill: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", store: "M4 9l1.500-5h13L20 9M4 9v11h16V9M4 9a2.700 2.700 0 0 0 5.300 0 2.700 2.700 0 0 0 5.400 0A2.700 2.700 0 0 0 20 9M10 20v-5h4v5", users: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-3.500 3-6 6.500-6s6.500 2.500 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.500 2.800 3.500 5.500",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3", table: "M4 9h16M6 9l-1.500 10M18 9l1.500 10M12 9v5M8 14h8", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.500 4.500", mail: "M3 6h18v12H3zM3 7l9 6 9-6", phone: "M6 3h3l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3C10.500 21 3 13.500 3 6a3 3 0 0 1 3-3z", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2",
  pin: "M12 21c4-4.500 7-8 7-11.500a7 7 0 0 0-14 0C5 13 8 16.500 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z", chart: "M4 20h16M7 16v-4M12 16V6M17 16v-7", card: "M3 6h18v12H3zM3 10h18M7 15h4", fork: "M7 3v8M4.500 3v5a2.500 2.500 0 0 0 5 0V3M7 11v10M17 3c-2 1-3 4-3 7h3zM17 10v11", alert: "M12 4l9 16H3zM12 10v4M12 17h.01", retry: "M4 12a8 8 0 1 0 2.500-5.800M4 4v4.500h4.500",
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={cx("shrink-0", name === "arrow" && "arrow", className)}><path d={PATHS[name]} /></svg>;
}

/** A page link. `to` with "#part" scrolls there after the page change. */
export function Go({ to, ...rest }: { to: string; children: ReactNode; className?: string; onClick?: () => void; "aria-current"?: "page" }) {
  return <Link to={to} viewTransition {...rest} />;
}

type Look = "primary" | "light" | "ghost" | "outline";
export function CtaLink({ to, look = "primary", arrow = look === "primary", children, className }: { to: string; look?: Look; arrow?: boolean; children: ReactNode; className?: string }) {
  return <Magnetic><Go to={to} className={cx("btn", `btn-${look}`, className)}>{children}{arrow && <Icon name="arrow" size={18} />}</Go></Magnetic>;
}
export const DemoCta = ({ look }: { look?: Look }) => <CtaLink to="/contact#book-demo" look={look} arrow>Book a Demo</CtaLink>;

export function MoreLink({ to, children, dark }: { to: string; children: ReactNode; dark?: boolean }) {
  return <Go to={to} className={cx("group inline-flex min-h-11 items-center gap-2 font-semibold", dark ? "text-ember" : "text-deep")}><span className="u-line">{children}</span><Icon name="arrow" size={18} /></Go>;
}

export function External(p: AnchorHTMLAttributes<HTMLAnchorElement>) { return <a rel="noopener" {...p} />; }

export function Eyebrow({ children, tone = "ember" }: { children: ReactNode; tone?: "ember" | "olive" | "amber" }) {
  return <p className={cx("eyebrow", tone === "ember" ? "text-deep" : tone === "olive" ? "text-olive-deep" : "text-amber")}>{children}</p>;
}

/** Eyebrow, heading and one paragraph: the opening of most sections. */
export function Intro({ eyebrow, title, children, dark, tone, className, as }: { eyebrow: string; title: string; children?: ReactNode; dark?: boolean; tone?: "ember" | "olive"; className?: string; as?: "h2" | "h3" }) {
  return (
    <div className={cx("grid gap-4", className)}>
      <Reveal kind="fade"><Eyebrow tone={dark ? "amber" : tone}>{eyebrow}</Eyebrow></Reveal>
      <Words as={as ?? "h2"} text={title} className="title-1" />
      {children && <Reveal delay={120} className={cx("max-w-[60ch] text-[1.05rem] leading-relaxed", dark ? "text-ivory/80" : "text-muted")}>{children}</Reveal>}
    </div>
  );
}

const files = import.meta.glob<string>("./assets/*.webp", { eager: true, query: "?url", import: "default" });
const url = (name: string) => files[`./assets/${name}.webp`] ?? "";
const TALL = new Set(["kitchen-pass"]);
const WIDE = new Set(["team", "dining-dark", "busy-room", "scan"]);
export type PhotoName = "team" | "guest-phone" | "table-qr" | "kitchen-pass" | "host" | "dining-dark" | "harissa" | "kitchen-line" | "busy-room" | "cafe" | "fine-dining" | "hotel" | "scan";
/** A photo in two sizes with its real proportions, so nothing jumps while it loads. Empty alt text marks decoration. */
export function Pic({ name, alt, className, eager, sizes = "(min-width: 1024px) 50vw, 100vw" }: { name: PhotoName; alt: string; className?: string; eager?: boolean; sizes?: string }) {
  const [w, h] = TALL.has(name) ? [896, 1200] : WIDE.has(name) ? [1376, 768] : [1200, 896];
  return <img src={url(name)} srcSet={`${url(`${name}-sm`)} 720w, ${url(name)} ${w}w`} sizes={sizes} width={w} height={h} alt={alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" className={className} />;
}
export const dishPhoto = (slug: string) => url(`dish-${slug}`);
export function DishPic({ slug, className }: { slug: string; className?: string }) {
  return <img src={dishPhoto(slug)} width={480} height={360} alt="" loading="lazy" decoding="async" className={cx("object-cover", className)} />;
}

/** Marks everything on this site that imitates the product. */
export const DemoTag = ({ dark, children = "Demo" }: { dark?: boolean; children?: ReactNode }) => <span className={cx("shrink-0 rounded-full px-2.5 py-1 text-xs font-medium", dark ? "bg-coal-2 text-amber" : "bg-blush text-deep")}>{children}</span>;

/** Arrow keys move between tabs, as the tab pattern asks. */
export function tabKeys(e: React.KeyboardEvent<HTMLElement>, index: number, count: number, pick: (n: number) => void) {
  const n = e.key === "ArrowRight" || e.key === "ArrowDown" ? (index + 1) % count : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (index - 1 + count) % count : e.key === "Home" ? 0 : e.key === "End" ? count - 1 : -1;
  if (n < 0) return;
  e.preventDefault();
  pick(n);
  e.currentTarget.closest('[role="tablist"]')?.querySelectorAll<HTMLElement>('[role="tab"]')[n]?.focus();
}
