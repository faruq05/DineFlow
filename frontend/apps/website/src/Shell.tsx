import { useEffect, useRef, useState } from "react";
import { Outlet, ScrollRestoration, useLocation } from "react-router-dom";
import { ScrollLine } from "./motion";
import { NAV, pageInfo, type NavItem } from "./site";
import { DemoCta, Go, Icon, cx } from "./ui";

/** Pages that open on a dark photo let the header sit on top of it. */
const DARK_TOP = new Set(["/", "/about", "/features", "/how-it-works"]);

export const Logo = () => (
  <span className="flex items-center gap-2.5 font-display text-xl font-bold tracking-tight">
    <svg aria-hidden viewBox="0 0 64 64" className="size-9 transition-transform duration-500 group-hover:-rotate-12"><circle cx="32" cy="32" r="32" fill="#e66a35" /><path d="M22 17h10.500C42 17 48 23 48 32s-6 15-15.500 15H22V17Zm7 6.300v17.400h3.300c5 0 8.400-3.300 8.400-8.700s-3.400-8.700-8.400-8.700H29Z" fill="#171714" /></svg>DineFlow
  </span>
);

export function Shell() {
  const { pathname, hash, state } = useLocation();
  // Switching a tab changes the address without moving the page.
  const stay = !!(state as { stay?: boolean } | null)?.stay;
  const path = pathname.replace(/\/+$/, "") || "/";
  const first = useRef(true);

  useEffect(() => {
    const info = pageInfo(path);
    document.title = info.title;
    const set = (sel: string, attr: string, v: string) => document.querySelector(sel)?.setAttribute(attr, v);
    set('meta[name="description"]', "content", info.description);
    set('meta[property="og:title"]', "content", info.title);
    set('meta[property="og:description"]', "content", info.description);
    for (const [sel, attr] of [['link[rel="canonical"]', "href"], ['meta[property="og:url"]', "content"]] as const) {
      const now = document.querySelector(sel)?.getAttribute(attr);
      if (now) set(sel, attr, new URL(path, now).toString());
    }
    // Tell screen readers a new page opened, but leave the first load alone.
    if (first.current) first.current = false;
    else document.getElementById("main")?.focus({ preventScroll: true });
  }, [path]);

  // The browser jumps to "#part" before the page exists when the address is opened directly.
  useEffect(() => { if (hash && !stay) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView(); }, [path, hash, stay]);

  return (
    <>
      <a href="#main" className="fixed left-4 top-3 z-[60] -translate-y-20 rounded-full bg-amber px-5 py-3 font-semibold text-ink focus:translate-y-0">Skip to content</a>
      <Header key="header" path={path} />
      <main id="main" tabIndex={-1} className="overflow-x-clip outline-none">
        <Outlet />
      </main>
      <Footer />
      <ScrollRestoration />
    </>
  );
}

function Header({ path }: { path: string }) {
  const { hash } = useLocation();
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const check = () => setSolid(window.scrollY > 24);
    check();
    window.addEventListener("scroll", check, { passive: true });
    return () => window.removeEventListener("scroll", check);
  }, []);
  useEffect(() => setOpen(false), [path, hash]);
  useEffect(() => {
    if (!open) return;
    const button = toggle.current;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); button?.focus(); }
      if (e.key !== "Tab") return;
      // Keep the keyboard inside the open menu and its close button.
      const stops = [button, ...(drawer.current?.querySelectorAll<HTMLElement>("a, button") ?? [])].filter((x): x is HTMLElement => !!x);
      const i = stops.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
    };
    const wide = window.matchMedia("(min-width: 1024px)");
    const close = () => { if (wide.matches) setOpen(false); };
    window.addEventListener("keydown", key);
    wide.addEventListener("change", close);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", key); wide.removeEventListener("change", close); };
  }, [open]);
  const dark = solid || open || !DARK_TOP.has(path);
  return (
    <header className={cx("vt-header fixed inset-x-0 top-0 z-50 text-ivory transition-colors duration-500", dark ? "bg-ink/95 backdrop-blur-md" : "bg-gradient-to-b from-ink/70 to-transparent")}>
      <div className="wrap flex h-[4.75rem] items-center justify-between gap-6">
        <Go to="/" className="group rounded-lg"><span className="sr-only">Home: </span><Logo /></Go>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1 text-[0.95rem] font-medium xl:gap-2">{NAV.map((n) => <NavEntry key={n.to} item={n} path={path} />)}</ul>
        </nav>
        <div className="flex items-center gap-2">
          <span className="hidden sm:block"><DemoCta /></span>
          <button ref={toggle} type="button" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)} className="grid size-12 place-items-center rounded-full border border-ivory/25 lg:hidden"><Icon key={String(open)} name={open ? "close" : "menu"} className="pop" /></button>
        </div>
      </div>
      <ScrollLine />
      <div id="mobile-menu" ref={drawer} inert={!open} className={cx("fixed inset-x-0 top-[4.75rem] h-[calc(100dvh-4.75rem)] overflow-y-auto bg-ink transition-[opacity,transform,visibility] duration-300 lg:hidden", open ? "visible" : "invisible -translate-y-3 opacity-0")}>
        <nav aria-label="Mobile" className="wrap flex min-h-full flex-col justify-between gap-10 py-8">
          <ul>
            {NAV.map((n, i) => (
              <li key={n.to} className={cx("border-b border-coal-2", open && "swap")} style={{ "--delay": `${i * 50}ms` } as React.CSSProperties}>
                <Go to={n.to} onClick={() => setOpen(false)} aria-current={path === n.to ? "page" : undefined} className={cx("flex items-center justify-between py-4 font-display text-2xl font-bold tracking-tight", path === n.to && "text-ember")}>{n.label}<Icon name="arrow" /></Go>
                {n.more && <ul className="-mt-1 flex flex-wrap gap-x-5 pb-3 text-[0.95rem] text-ivory/75">{n.more.map((m) => <li key={m.to}><Go to={m.to} onClick={() => setOpen(false)} className="inline-flex min-h-10 items-center">{m.label}</Go></li>)}</ul>}
              </li>
            ))}
          </ul>
          <Go to="/contact#book-demo" onClick={() => setOpen(false)} className="btn btn-primary w-full">Book a Demo<Icon name="arrow" size={18} /></Go>
        </nav>
      </div>
    </header>
  );
}

/** A mouse opens the menu by hovering, so its click must not close it again; keyboard and touch switch it. */
function NavEntry({ item, path }: { item: NavItem; path: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLLIElement>(null);
  const here = path === item.to;
  const link = <Go to={item.to} aria-current={here ? "page" : undefined} onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-lg px-2.5 text-ivory/85 transition-colors hover:text-ivory aria-[current]:text-ivory group"><span className={cx("u-line", here && "!bg-[length:100%_1.5px]")}>{item.label}</span></Go>;
  if (!item.more) return <li>{link}</li>;
  return (
    <li ref={box} className="relative flex items-center" onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(false); }}
      onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setOpen(false); }} onKeyDown={(e) => { if (e.key === "Escape" && open) { setOpen(false); box.current?.querySelector("button")?.focus(); } }}>
      {link}
      <button type="button" aria-expanded={open} aria-label={`More in ${item.label}`} onClick={(e) => setOpen((e.nativeEvent as PointerEvent).pointerType === "mouse" || !open)} className="-ml-2 grid size-8 place-items-center rounded-full text-ivory/70 hover:text-ivory"><Icon name="down" size={15} className={cx("transition-transform duration-300", open && "rotate-180")} /></button>
      <div className={cx("absolute left-1/2 top-full w-80 -translate-x-1/2 pt-3 transition-[opacity,translate,visibility] duration-300", open ? "visible" : "invisible translate-y-2 opacity-0")}>
        <ul className="rounded-2xl border border-coal-2 bg-coal p-2 shadow-2xl">
          {item.more.map((m) => <li key={m.to}><Go to={m.to} onClick={() => setOpen(false)} className="group flex items-center justify-between gap-3 rounded-xl px-4 py-3 transition-colors hover:bg-coal-2"><span><b className="block font-semibold">{m.label}</b><span className="text-sm font-normal text-ivory/65">{m.note}</span></span><Icon name="arrow" size={16} className="text-ember" /></Go></li>)}
        </ul>
      </div>
    </li>
  );
}

const FOOT = [
  { title: "Explore", links: [["/", "Home"], ["/about", "About"], ["/features", "Features"], ["/how-it-works", "How It Works"]] },
  { title: "Product", links: [["/how-it-works#ai-assistant", "AI dining assistant"], ["/how-it-works#pricing", "Pricing"], ["/features#faq", "FAQ"], ["/login", "Log In"]] },
  { title: "Connect", links: [["/contact#book-demo", "Book a Demo"], ["/contact#contact", "Contact Us"], ["/privacy", "Privacy Policy"], ["/terms", "Terms of Service"]] },
] as const;

function Footer() {
  return (
    <footer className="grain bg-ink text-ivory">
      <div className="wrap grid gap-12 py-16 md:grid-cols-[1.6fr_repeat(3,1fr)]">
        <div><Go to="/" className="group inline-block"><span className="sr-only">Home: </span><Logo /></Go><p className="mt-4 max-w-[34ch] text-ivory/70">Dine-in ordering and restaurant operations, connected from the first scan to the final bill.</p></div>
        {FOOT.map((c) => (
          <nav key={c.title} aria-label={c.title}><h2 className="eyebrow text-amber">{c.title}</h2><ul className="mt-3">{c.links.map(([to, label]) => <li key={to}><Go to={to} className="inline-flex min-h-10 items-center text-ivory/80 transition-colors hover:text-ivory"><span className="u-line">{label}</span></Go></li>)}</ul></nav>
        ))}
      </div>
      <div className="wrap"><div className="flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-coal-2 py-6 text-sm text-ivory/60"><p>© {new Date().getFullYear()} DineFlow</p><p>Screens and menus on this site are illustrations with sample data.</p></div></div>
    </footer>
  );
}
