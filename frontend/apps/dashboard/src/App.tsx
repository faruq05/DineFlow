import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { restaurant } from "@dineflow/mocks";
import { defaultTheme, mergeTheme, useTheme, type ThemePatch } from "@dineflow/theme";
import { Assistant, Icon, Sheet, cx, type IconName } from "@dineflow/ui";
import { api, ApiError, session, toOrder, type ApiOrder, type ServiceRequest } from "./api";
import { staffReply } from "./brain";
import { Login } from "./Login";
import { Kitchen, Pipeline } from "./pages/Board";
import { Floor } from "./pages/Floor";
import { MenuEditor } from "./pages/MenuEditor";
import { Cancellations, Cashier } from "./pages/Money";
import { Activity, Alerts, Expenses, Inventory, Report } from "./pages/Office";
import { QrTables } from "./pages/QrTables";
import { SettingsPage, type RestaurantSettings } from "./pages/Settings";
import { TakeOrder } from "./pages/TakeOrder";

type Role = "owner" | "waiter" | "kitchen";
const ALL: Role[] = ["owner", "waiter", "kitchen"];
const FLOOR: Role[] = ["owner", "waiter"];
const OWNER: Role[] = ["owner"];

const NAV: { to: string; label: string; icon: IconName; roles: Role[] }[] = [
  { to: "/tables", label: "Table floor", icon: "table", roles: FLOOR },
  { to: "/take-order", label: "Take order", icon: "plus", roles: FLOOR },
  { to: "/kitchen", label: "Kitchen display", icon: "flame", roles: ALL },
  { to: "/orders", label: "Order tracking", icon: "orders", roles: ALL },
  { to: "/bills", label: "Cashier", icon: "cash", roles: FLOOR },
  { to: "/cancellations", label: "Cancel and refund", icon: "undo", roles: FLOOR },
  { to: "/menu", label: "Menu editor", icon: "book", roles: ALL },
  { to: "/qr", label: "QR management", icon: "qr", roles: OWNER },
  { to: "/report", label: "Daily report", icon: "chart", roles: OWNER },
  { to: "/inventory", label: "Inventory", icon: "box", roles: ALL },
  { to: "/expenses", label: "Expenses", icon: "coin", roles: OWNER },
  { to: "/alerts", label: "Notifications", icon: "bell", roles: ALL },
  { to: "/activity", label: "Activity log", icon: "log", roles: OWNER },
  { to: "/settings", label: "Settings", icon: "settings", roles: OWNER },
];
const HOME: Record<Role, string> = { owner: "/tables", waiter: "/tables", kitchen: "/kitchen" };
/** The four destinations kept within thumb reach on phones. */
const DOCK: Record<Role, string[]> = { owner: ["/tables", "/orders", "/bills", "/alerts"], waiter: ["/tables", "/orders", "/bills", "/alerts"], kitchen: ["/kitchen", "/orders", "/inventory", "/alerts"] };

export function App() {
  const [signedIn, setSignedIn] = useState(() => !!session.get());
  if (!signedIn) return <Login onDone={() => setSignedIn(true)} />;
  return (
    <BrowserRouter>
      <Shell onSignOut={() => { session.set(null); setSignedIn(false); }} />
    </BrowserRouter>
  );
}

const POLL_MS = 4000;

function Shell({ onSignOut }: { onSignOut: () => void }) {
  const go = useNavigate();
  const { pathname } = useLocation();
  const { setTheme } = useTheme();
  const [orders, setOrders] = useState<ApiOrder[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [me, setMe] = useState<{ name: string; role: Role } | null>(null);
  const [offline, setOffline] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const signOut = useRef(onSignOut);
  signOut.current = onSignOut;

  const applySettings = useCallback((s: RestaurantSettings) => {
    // Money formatting reads this object; fill it from the restaurant's own settings.
    Object.assign(restaurant, { name: s.name, currency: s.currency, locale: s.locale === "bn" ? "bn-BD" : "en-BD", serviceChargeBps: s.service_charge_bps, taxBps: s.tax_bps, dutyBps: s.duty_bps });
    setSettings(s);
  }, []);

  const fail = useCallback((e: Error) => { if (e instanceof ApiError && e.status === 401) signOut.current(); else setOffline(true); }, []);
  const refresh = useCallback(() => Promise.all([
    api<{ data: ApiOrder[] }>("/dashboard/orders").then((r) => { setOrders(r.data); setOffline(false); }, fail),
    api<{ data: ServiceRequest[] }>("/dashboard/requests").then((r) => setRequests(r.data), fail),
  ]), [fail]);

  useEffect(() => {
    api<{ user: { name: string; role: Role } }>("/me").then((r) => setMe(r.user), fail);
    api<{ data: RestaurantSettings }>("/dashboard/settings").then((r) => {
      applySettings(r.data);
      setTheme(mergeTheme(defaultTheme, (r.data.theme ?? {}) as ThemePatch));
    }, fail);
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [applySettings, refresh, fail, setTheme]);

  useEffect(() => { setMenuOpen(false); window.scrollTo(0, 0); }, [pathname]);

  if (!me || !settings) return <p role="status" className="grid min-h-dvh place-items-center text-muted">{offline ? "Can’t reach the server. Retrying…" : "Opening your workspace…"}</p>;

  const role = me.role;
  const nav = NAV.filter((n) => n.roles.includes(role));
  const alerts = requests.length + orders.filter((o) => o.status === "New").length;
  const badge = (to: string) => (to === "/alerts" && alerts > 0 ? alerts : null);
  const allow = (to: string, element: React.ReactNode) => (nav.some((n) => n.to === to) ? element : <Navigate to={HOME[role]} replace />);
  const leave = () => { void api("/auth/logout", { method: "POST" }).catch(() => {}); onSignOut(); };

  const links = (
    <ul className="grid gap-1">
      {nav.map((n) => (
        <li key={n.to}>
          <NavLink to={n.to} className={({ isActive }) => cx("flex items-center gap-3 rounded-button px-3 py-2.5 text-sm transition",
            isActive ? "bg-primary font-medium text-primary-fg" : "text-muted hover:bg-fg/8 hover:text-fg")}>
            <Icon name={n.icon} size={18} /><span className="flex-1">{n.label}</span>
            {badge(n.to) && <span className="rounded-full bg-accent px-2 text-xs font-semibold text-accent-fg">{badge(n.to)}</span>}
          </NavLink>
        </li>
      ))}
    </ul>
  );
  const account = (
    <div className="flex items-center gap-3 border-t border-line pt-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 font-display font-bold text-primary">{me.name.charAt(0)}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{me.name}</span><span className="block text-xs capitalize text-muted">{role}</span></span>
      <button type="button" onClick={leave} aria-label="Sign out" className="grid size-9 cursor-pointer place-items-center rounded-full text-muted hover:bg-fg/8 hover:text-fg"><Icon name="logout" size={18} /></button>
    </div>
  );
  const brand = (
    <div>
      <p className="truncate font-display text-lg font-bold">{settings.name}</p>
      <p className="truncate text-xs text-muted">{settings.branch ?? "DineFlow"}</p>
      {offline && <p role="alert" className="text-xs text-danger">Connection lost. Retrying…</p>}
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <nav aria-label="Main" className="hidden border-r border-line bg-low p-4 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-4 print:hidden">
        {brand}
        <div className="no-scrollbar -mx-1 flex-1 overflow-y-auto px-1">{links}</div>
        {account}
      </nav>

      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur lg:hidden print:hidden">
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface"><Icon name="menu" /></button>
        <div className="min-w-0 flex-1">{brand}</div>
      </header>
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu" side="right">
        <div className="grid gap-4">{links}{account}</div>
      </Sheet>

      <main className="min-w-0 p-4 pb-28 sm:p-6 lg:p-8 print:p-0">
        <Routes>
          <Route path="/tables" element={allow("/tables", <Floor />)} />
          <Route path="/take-order" element={allow("/take-order", <TakeOrder />)} />
          <Route path="/kitchen" element={<Kitchen orders={orders} refresh={refresh} />} />
          <Route path="/orders" element={<Pipeline orders={orders} refresh={refresh} onSettle={() => go(role === "kitchen" ? "/orders" : "/bills")} />} />
          <Route path="/bills" element={allow("/bills", <Cashier />)} />
          <Route path="/cancellations" element={allow("/cancellations", <Cancellations orders={orders} refresh={refresh} owner={role === "owner"} />)} />
          <Route path="/menu" element={<MenuEditor owner={role === "owner"} />} />
          <Route path="/qr" element={allow("/qr", <QrTables owner />)} />
          <Route path="/report" element={allow("/report", <Report />)} />
          <Route path="/inventory" element={<Inventory owner={role === "owner"} />} />
          <Route path="/expenses" element={allow("/expenses", <Expenses />)} />
          <Route path="/alerts" element={<Alerts orders={orders} requests={requests} refresh={refresh} />} />
          <Route path="/activity" element={allow("/activity", <Activity />)} />
          <Route path="/settings" element={allow("/settings", <SettingsPage settings={settings} onSaved={applySettings} />)} />
          <Route path="*" element={<Navigate to={HOME[role]} replace />} />
        </Routes>
      </main>

      <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden">
        {DOCK[role].map((to) => nav.find((n) => n.to === to)!).map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => cx("relative flex flex-col items-center gap-1 py-2.5 text-[0.7rem]", isActive ? "font-semibold text-primary" : "text-muted")}>
            <Icon name={n.icon} />{n.label}
            {badge(n.to) && <span className="absolute left-1/2 top-1 ml-2 rounded-full bg-accent px-1.5 text-[0.65rem] font-semibold text-accent-fg">{badge(n.to)}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Kept off the till, order and form screens so it never covers their buttons. */}
      {["/tables", "/orders", "/alerts"].includes(pathname) && (
        <Assistant title="Service assistant" note="Demo assistant · reads the live orders, changes nothing" storageKey="dineflow.dashboard.assistant"
          greeting={<>Ask about <span className="text-primary">orders or a table.</span></>} placeholder="Try “Table 4”"
          quickStarts={[
            { icon: "clock", label: "Who is waiting longest?", prompt: "Who is waiting longest?" },
            { icon: "bill", label: "Unpaid bills", prompt: "Summary of unpaid bills" },
            { icon: "table", label: "Table 4", prompt: "Table 4" },
            { icon: "orders", label: "Open orders", prompt: "What orders are open?" },
          ]}
          respond={(p) => staffReply(p, orders.map(toOrder), go)} />
      )}
    </div>
  );
}
