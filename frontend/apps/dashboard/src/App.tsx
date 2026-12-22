import { localeFor, setDefaultLang, tr } from "@dineflow/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { restaurant } from "@dineflow/mocks";
import { defaultTheme, mergeTheme, useTheme, type ThemePatch } from "@dineflow/theme";
import { Button, Icon, LangSwitch, Sheet, StateScreen, cx, type IconName } from "@dineflow/ui";
import { setTimeZone } from "./kit";
import { api, ApiError, session, type ApiOrder, type ServiceRequest } from "./api";
import { Login } from "./Login";
import { AiWaiter } from "./pages/AiWaiter";
import { Kitchen, Pipeline } from "./pages/Board";
import { Coupons } from "./pages/Coupons";
import { Offers } from "./pages/Offers";
import { Floor } from "./pages/Floor";
import { History } from "./pages/History";
import { MenuEditor } from "./pages/MenuEditor";
import { Overview } from "./pages/Overview";
import { Cancellations, Cashier } from "./pages/Money";
import { Activity, Alerts, Report } from "./pages/Office";
import { Reviews } from "./pages/Reviews";
import { Subscription } from "./pages/Subscription";
import { Support, TicketPage } from "./pages/Support";
import { QrTables } from "./pages/QrTables";
import { SettingsPage, type RestaurantSettings } from "./pages/Settings";
import { TakeOrder } from "./pages/TakeOrder";

type Role = "owner" | "waiter" | "kitchen";
type Me = { name: string; role: Role };
const ALL: Role[] = ["owner", "waiter", "kitchen"];
const FLOOR: Role[] = ["owner", "waiter"];
const OWNER: Role[] = ["owner"];

type Group = "Service" | "Manage" | "Insights" | "Help";
const NAV: { to: string; label: string; short?: string; icon: IconName; roles: Role[]; group: Group }[] = [
  { to: "/overview", label: tr("Overview"), icon: "home", roles: FLOOR, group: "Service" },
  { to: "/tables", label: tr("Table floor"), short: tr("Tables"), icon: "table", roles: FLOOR, group: "Service" },
  { to: "/take-order", label: tr("Take order"), icon: "plus", roles: FLOOR, group: "Service" },
  { to: "/kitchen", label: tr("Kitchen display"), short: tr("Kitchen"), icon: "flame", roles: ALL, group: "Service" },
  { to: "/orders", label: tr("Order tracking"), short: tr("Orders"), icon: "orders", roles: ALL, group: "Service" },
  { to: "/bills", label: tr("Cashier"), icon: "cash", roles: FLOOR, group: "Service" },
  { to: "/history", label: tr("Order history"), icon: "clock", roles: FLOOR, group: "Manage" },
  { to: "/cancellations", label: tr("Cancel and refund"), icon: "undo", roles: FLOOR, group: "Manage" },
  { to: "/menu", label: tr("Menu editor"), short: tr("Menu"), icon: "book", roles: ALL, group: "Manage" },
  { to: "/offers", label: tr("Offers"), icon: "spark", roles: OWNER, group: "Manage" },
  { to: "/coupons", label: tr("Coupons"), icon: "coin", roles: OWNER, group: "Manage" },
  { to: "/ai-waiter", label: tr("AI Waiter"), icon: "spark", roles: OWNER, group: "Manage" },
  { to: "/qr", label: tr("QR management"), icon: "qr", roles: OWNER, group: "Manage" },
  { to: "/settings", label: tr("Settings"), icon: "settings", roles: OWNER, group: "Manage" },
  { to: "/report", label: tr("Daily report"), icon: "chart", roles: OWNER, group: "Insights" },
  { to: "/reviews", label: tr("Reviews"), icon: "heart", roles: OWNER, group: "Insights" },
  { to: "/alerts", label: tr("Notifications"), short: tr("Alerts"), icon: "bell", roles: ALL, group: "Insights" },
  { to: "/activity", label: tr("Activity log"), icon: "log", roles: OWNER, group: "Insights" },
  { to: "/help/support", label: tr("Support tickets"), short: tr("Support"), icon: "orders", roles: OWNER, group: "Help" },
  { to: "/help/subscription", label: tr("Subscription"), icon: "card", roles: OWNER, group: "Help" },
];
const HOME: Record<Role, string> = { owner: "/overview", waiter: "/overview", kitchen: "/kitchen" };
/** The four destinations kept within thumb reach on phones. */
const DOCK: Record<Role, string[]> = { owner: ["/overview", "/tables", "/orders", "/bills"], waiter: ["/overview", "/tables", "/orders", "/bills"], kitchen: ["/kitchen", "/orders", "/menu", "/alerts"] };

export function App() {
  const [signedIn, setSignedIn] = useState(() => !!session.get());
  if (!signedIn) return <Login onDone={() => setSignedIn(true)} />;
  return <Account onSignOut={() => { session.set(null); setSignedIn(false); }} />;
}

/** Restaurant staff only: DineFlow's own staff sign in to the separate platform app. */
function Account({ onSignOut }: { onSignOut: () => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const signOut = useRef(onSignOut);
  signOut.current = onSignOut;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const load = () => api<{ user: Me }>("/me").then((r) => setMe(r.user), (e: Error) => {
      if (e instanceof ApiError && e.status === 401) return signOut.current();
      setFailed(true);
      timer = setTimeout(load, POLL_MS);
    });
    void load();
    return () => clearTimeout(timer);
  }, []);

  if (!me) return <StateScreen busy icon="table" title={tr("Opening your workspace")}>{failed ? tr("Can’t reach the server. Retrying…") : tr("One moment…")}</StateScreen>;
  return (
    <BrowserRouter>
      <Shell me={me} onSignOut={onSignOut} />
    </BrowserRouter>
  );
}

const POLL_MS = 4000;

function Shell({ me, onSignOut }: { me: { name: string; role: Role }; onSignOut: () => void }) {
  const go = useNavigate();
  const { pathname } = useLocation();
  const { setTheme } = useTheme();
  const [orders, setOrders] = useState<ApiOrder[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [settings, setSettings] = useState<RestaurantSettings | null>(null);
  const [offline, setOffline] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpUnread, setHelpUnread] = useState(0);
  const signOut = useRef(onSignOut);
  signOut.current = onSignOut;

  const applySettings = useCallback((s: RestaurantSettings) => {
    setDefaultLang(s.locale);
    setTimeZone(s.timezone);
    // Money formatting reads this object; fill it from the restaurant's own settings.
    Object.assign(restaurant, { name: s.name, currency: s.currency, locale: localeFor(), charges: s.charges });
    setSettings(s);
  }, []);

  const fail = useCallback((e: Error) => { if (e instanceof ApiError && e.status === 401) signOut.current(); else setOffline(true); }, []);
  const refresh = useCallback(() => Promise.all([
    api<{ data: ApiOrder[] }>("/dashboard/orders").then((r) => { setOrders(r.data); setOffline(false); }, fail),
    api<{ data: ServiceRequest[] }>("/dashboard/requests").then((r) => setRequests(r.data), fail),
  ]), [fail]);

  useEffect(() => {
    api<{ data: RestaurantSettings }>("/dashboard/settings").then((r) => {
      applySettings(r.data);
      setTheme(mergeTheme(defaultTheme, (r.data.theme ?? {}) as ThemePatch));
    }, fail);
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [applySettings, refresh, fail, setTheme]);

  // Replies and decisions from DineFlow, for the owner. Read now and then; it does not need the fast board refresh.
  const loadHelp = useCallback(() => {
    if (me.role === "owner") void api<{ unread: number }>("/dashboard/help/notifications").then((r) => setHelpUnread(r.unread), () => {});
  }, [me.role]);
  useEffect(() => {
    loadHelp();
    const timer = setInterval(() => { if (!document.hidden) loadHelp(); }, 30000);
    return () => clearInterval(timer);
  }, [loadHelp]);

  useEffect(() => { setMenuOpen(false); window.scrollTo(0, 0); }, [pathname]);

  if (!settings) return <StateScreen busy icon="table" title={tr("Opening your workspace")}>{offline ? tr("Can’t reach the server. Retrying…") : tr("One moment…")}</StateScreen>;

  const role = me.role;
  const nav = NAV.filter((n) => n.roles.includes(role));
  const alerts = requests.length + orders.filter((o) => o.status === "New").length;
  const badge = (to: string) => (to === "/alerts" && alerts > 0 ? alerts : to.startsWith("/help/") && helpUnread > 0 ? helpUnread : null);
  const allow = (to: string, element: React.ReactNode) => (nav.some((n) => n.to === to) ? element : <Navigate to={HOME[role]} replace />);
  const leave = () => { void api("/auth/logout", { method: "POST" }).catch(() => {}); onSignOut(); };

  const links = (dark: boolean) => (
    <div className="grid gap-4">
      {(["Service", "Manage", "Insights", "Help"] as const).map((group) => {
        const items = nav.filter((n) => n.group === group);
        return items.length === 0 ? null : (
          <div key={group}>
            <p className={cx("df-eyebrow mb-1.5 px-3", dark ? "opacity-55" : "text-muted")}>{group === "Help" ? tr("Help and subscription") : tr(group)}</p>
            <ul className="grid gap-0.5">
              {items.map((n) => (
                <li key={n.to}>
                  <NavLink to={n.to} className={({ isActive }) => cx("flex items-center gap-3 rounded-md px-3 py-2 text-sm transition",
                    isActive ? "bg-primary font-semibold text-primary-fg shadow-card" : dark ? "opacity-80 hover:bg-white/10 hover:opacity-100" : "text-muted hover:bg-fg/8 hover:text-fg")}>
                    <Icon name={n.icon} size={18} /><span className="flex-1">{n.label}</span>
                    {badge(n.to) && <span className="rounded-full bg-accent px-2 text-xs font-semibold text-accent-fg">{badge(n.to)}</span>}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
  const account = (dark: boolean) => (
    <div className={cx("flex items-center gap-3 border-t pt-3", dark ? "border-white/15" : "border-line")}>
      <span className={cx("grid size-10 shrink-0 place-items-center rounded-full font-display font-bold", dark ? "bg-white/15" : "bg-primary/12 text-primary")}>{me.name.charAt(0)}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{me.name}</span><span className={cx("block text-xs capitalize", dark ? "opacity-60" : "text-muted")}>{tr(role)}</span></span>
      <button type="button" onClick={leave} aria-label={tr("Sign out")} className={cx("grid size-9 cursor-pointer place-items-center rounded-full", dark ? "hover:bg-white/10" : "text-muted hover:bg-fg/8 hover:text-fg")}><Icon name="logout" size={18} /></button>
    </div>
  );
  const mark = <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary font-display text-lg font-bold text-primary-fg shadow-card">{settings.name.replace(/^The\s+/i, "").charAt(0)}</span>;
  const current = nav.find((n) => n.to === pathname);
  const bell = (
    <NavLink to="/alerts" aria-label={tr("Notifications{0}", alerts ? tr(", {0} open", alerts) : "")} className="relative grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface hover:border-primary">
      <Icon name="bell" size={18} />
      {alerts > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-primary px-1 font-mono text-[0.65rem] text-primary-fg">{alerts}</span>}
    </NavLink>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <nav aria-label={tr("Main")} className="df-ink hidden p-4 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-5 print:hidden">
        <div className="flex items-center gap-3">
          {mark}
          <div className="min-w-0">
            <p className="truncate font-display text-base font-bold">{settings.name}</p>
            <p className="truncate text-xs opacity-60">{settings.branch ?? tr("DineFlow")}</p>
          </div>
        </div>
        <div className="no-scrollbar -mx-1 flex-1 overflow-y-auto px-1">{links(true)}</div>
        {account(true)}
      </nav>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line/70 bg-bg/92 px-4 py-2.5 backdrop-blur lg:px-8 print:hidden">
          <button type="button" onClick={() => setMenuOpen(true)} aria-label={tr("Open menu")} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface lg:hidden"><Icon name="menu" /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-bold lg:hidden">{settings.name}</p>
            <p className="hidden text-sm font-semibold lg:block">{current?.label ?? tr("DineFlow")}</p>
            <p className={cx("truncate text-xs", offline ? "font-semibold text-danger" : "text-muted")} role={offline ? "alert" : undefined}>
              {offline ? tr("Connection lost. Retrying…") : <><span className="mr-1.5 inline-block size-1.5 rounded-full bg-success align-middle" />{tr("Live ·")}{" "}{settings.branch ?? tr("updates by itself")}</>}
            </p>
          </div>
          {role !== "kitchen" && <div className="hidden sm:block"><Button onClick={() => go("/take-order")}><Icon name="plus" size={16} />{tr("New order")}</Button></div>}
          <LangSwitch />
          {bell}
        </header>
        <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={tr("Menu")} side="right">
          <div className="grid gap-4">{links(false)}{account(false)}</div>
        </Sheet>

        <main className="mx-auto w-full max-w-[100rem] min-w-0 p-4 pb-28 sm:p-6 sm:pb-28 lg:p-8 lg:pb-10 print:p-0">
        <Routes>
          <Route path="/overview" element={allow("/overview", <Overview name={me.name} restaurant={settings.name} owner={role === "owner"} orders={orders} requests={requests} />)} />
          <Route path="/tables" element={allow("/tables", <Floor />)} />
          <Route path="/take-order" element={allow("/take-order", <TakeOrder />)} />
          <Route path="/kitchen" element={<Kitchen orders={orders} refresh={refresh} />} />
          <Route path="/orders" element={<Pipeline orders={orders} refresh={refresh} onSettle={() => go(role === "kitchen" ? "/orders" : "/bills")} />} />
          <Route path="/history" element={allow("/history", <History />)} />
          <Route path="/bills" element={allow("/bills", <Cashier />)} />
          <Route path="/cancellations" element={allow("/cancellations", <Cancellations orders={orders} refresh={refresh} owner={role === "owner"} />)} />
          <Route path="/menu" element={<MenuEditor owner={role === "owner"} />} />
          <Route path="/offers" element={allow("/offers", <Offers />)} />
          <Route path="/coupons" element={allow("/coupons", <Coupons />)} />
          <Route path="/ai-waiter" element={allow("/ai-waiter", <AiWaiter />)} />
          <Route path="/qr" element={allow("/qr", <QrTables owner />)} />
          <Route path="/report" element={allow("/report", <Report />)} />
          <Route path="/alerts" element={<Alerts orders={orders} requests={requests} refresh={refresh} />} />
          <Route path="/reviews" element={allow("/reviews", <Reviews />)} />
          <Route path="/activity" element={allow("/activity", <Activity />)} />
          <Route path="/help/support" element={allow("/help/support", <Support onRead={loadHelp} />)} />
          <Route path="/help/support/:id" element={allow("/help/support", <TicketPage onRead={loadHelp} />)} />
          <Route path="/help/subscription" element={allow("/help/subscription", <Subscription onRead={loadHelp} />)} />
          <Route path="/settings" element={allow("/settings", <SettingsPage settings={settings} onSaved={applySettings} />)} />
          <Route path="*" element={<Navigate to={HOME[role]} replace />} />
        </Routes>
        </main>
      </div>

      <nav aria-label={tr("Shortcuts")} className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line/70 bg-surface/95 shadow-pop pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden">
        {DOCK[role].map((to) => nav.find((n) => n.to === to)!).map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => cx("relative flex flex-col items-center gap-1 py-2.5 text-[0.7rem]", isActive ? "font-semibold text-primary" : "text-muted")}>
            <Icon name={n.icon} />{n.short ?? n.label}
            {badge(n.to) && <span className="absolute left-1/2 top-1 ml-2 rounded-full bg-accent px-1.5 text-[0.65rem] font-semibold text-accent-fg">{badge(n.to)}</span>}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
