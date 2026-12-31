import { tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { setMode, useTheme } from "@dineflow/theme";
import { Icon, LangSwitch, Sheet, StateScreen, ThemePanel, cx, type IconName } from "@dineflow/ui";
import { api, session, SIGNED_OUT } from "./api";
import { Empty, PermissionProvider } from "./kit";
import { Login } from "./Login";
import { Access } from "./pages/Access";
import { Accounts } from "./pages/Accounts";
import { Finance } from "./pages/Finance";
import { Messaging } from "./pages/Messaging";
import { Monitoring } from "./pages/Monitoring";
import { Invoices } from "./pages/Invoices";
import { Plans } from "./pages/Plans";
import { ProfitLoss } from "./pages/ProfitLoss";
import { Equity } from "./pages/Equity";
import { Settings } from "./pages/Settings";
import { Usage } from "./pages/Usage";
import { Subscriptions } from "./pages/Subscriptions";
import { Bell, SupportCenter } from "./pages/Support";
import { Activity } from "./pages/Activity";
import { Ai } from "./pages/Ai";
import { Overview } from "./pages/Overview";
import { RestaurantPage } from "./pages/RestaurantPage";
import { Restaurants } from "./pages/Restaurants";
import type { Me } from "./types";

type NavGroup = "Overview" | "Customers" | "Money" | "Equity" | "Platform";
interface NavItem { to: string; label: string; icon: IconName; end?: boolean; needs: string; group: NavGroup }
/** Sidebar sections, in order. A section is hidden when none of its pages is allowed. */
const GROUPS: { id: NavGroup; label: string }[] = [
  { id: "Overview", label: tr("Overview") },
  { id: "Customers", label: tr("Restaurants and support") },
  { id: "Money", label: tr("Money") },
  { id: "Equity", label: tr("Owners") },
  { id: "Platform", label: tr("Platform") },
];
/** Every entry names the permission that shows it. The server checks the same permission on each request. */
const ALL_NAV: NavItem[] = [
  { to: "/", label: tr("Overview"), icon: "home", end: true, needs: "overview.view", group: "Overview" as NavGroup },
  { to: "/restaurants", label: tr("Restaurants"), icon: "table", needs: "restaurants.view", group: "Customers" as NavGroup },
  { to: "/subscriptions", label: tr("Subscriptions"), icon: "card", needs: "plans.view", group: "Customers" as NavGroup },
  { to: "/plans", label: tr("Plans"), icon: "book", needs: "plans.view", group: "Customers" as NavGroup },
  { to: "/invoices", label: tr("Invoices"), icon: "bill", needs: "payments.view", group: "Customers" as NavGroup },
  { to: "/finance", label: tr("Revenue and expenses"), icon: "cash", needs: "finance.view", group: "Money" as NavGroup },
  { to: "/accounts", label: tr("Cash and accounts"), icon: "coin", needs: "finance.view", group: "Money" as NavGroup },
  { to: "/support", label: tr("Support center"), icon: "orders", needs: "support.view|requests.view", group: "Customers" as NavGroup },
  { to: "/profit", label: tr("Profit and loss"), icon: "chart", needs: "reports.view", group: "Money" as NavGroup },
  { to: "/shareholders", label: tr("Shareholders and commissions"), icon: "users", needs: "shareholders.view", group: "Equity" as NavGroup },
  { to: "/messaging", label: tr("Messaging"), icon: "bell", needs: "messaging.view", group: "Platform" as NavGroup },
  { to: "/monitoring", label: tr("Monitoring"), icon: "spark", needs: "monitoring.view", group: "Platform" as NavGroup },
  { to: "/usage", label: tr("Usage and costs"), icon: "chart", needs: "usage.view", group: "Platform" as NavGroup },
  { to: "/ai", label: tr("AI management"), icon: "spark", needs: "ai.manage", group: "Platform" as NavGroup },
  { to: "/settings", label: tr("Settings"), icon: "settings", needs: "settings.manage", group: "Platform" as NavGroup },
  { to: "/activity", label: tr("Activity log"), icon: "log", needs: "audit.view", group: "Platform" as NavGroup },
  { to: "/access", label: tr("Staff and roles"), icon: "users", needs: "admins.manage", group: "Platform" as NavGroup },
];

export function App() {
  const [signedIn, setSignedIn] = useState(() => !!session.get());
  useEffect(() => {
    const out = () => setSignedIn(false);
    window.addEventListener(SIGNED_OUT, out);
    return () => window.removeEventListener(SIGNED_OUT, out);
  }, []);
  if (!signedIn) return <Login onDone={() => setSignedIn(true)} />;
  return (
    <BrowserRouter>
      <Shell onSignOut={() => { session.set(null); setSignedIn(false); }} />
    </BrowserRouter>
  );
}

function Shell({ onSignOut }: { onSignOut: () => void }) {
  const { pathname } = useLocation();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const load = () => api<{ user: Me }>("/platform/me").then((r) => setMe(r.user), (e: Error & { status?: number }) => {
      if (e.status === 403) return onSignOut(); // not a platform account
      setFailed(true);
      timer = setTimeout(load, 4000);
    });
    void load();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setMenuOpen(false); window.scrollTo(0, 0); }, [pathname]);

  if (!me) return <StateScreen busy icon="table" title={tr("Opening the platform")}>{failed ? tr("Can’t reach the server. Retrying…") : tr("One moment…")}</StateScreen>;

  const NAV = ALL_NAV.filter((n) => n.needs.split("|").some((p) => me.permissions.includes(p)));
  const allowed = (needs: string) => me.permissions.includes(needs);
  const leave = () => { void api("/platform/auth/logout", { method: "POST" }).catch(() => {}); onSignOut(); };
  const current = NAV.find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)));
  const links = (dark: boolean) => (
    <div className="grid gap-3">
      {GROUPS.map((g) => { const items = NAV.filter((n) => n.group === g.id); return items.length === 0 ? null : (
      <section key={g.id} aria-label={g.label}>
        <p className={cx("px-3 pb-1 text-[0.7rem] font-semibold uppercase tracking-wider", dark ? "opacity-50" : "text-muted")}>{g.label}</p>
    <ul className="grid gap-0.5">
      {items.map((n) => (
        <li key={n.to}>
          <NavLink to={n.to} end={n.end} className={({ isActive }) => cx("flex items-center gap-3 rounded-md px-3 py-2 text-sm transition",
            isActive ? "bg-primary font-semibold text-primary-fg shadow-card" : dark ? "opacity-80 hover:bg-white/10 hover:opacity-100" : "text-muted hover:bg-fg/8 hover:text-fg")}>
            <Icon name={n.icon} size={18} /><span className="flex-1">{n.label}</span>
          </NavLink>
        </li>
      ))}
    </ul>
      </section>); })}
    </div>
  );
  const account = (dark: boolean) => (
    <div className={cx("flex items-center gap-3 border-t pt-3", dark ? "border-white/15" : "border-line")}>
      <span className={cx("grid size-10 shrink-0 place-items-center rounded-full font-display font-bold", dark ? "bg-white/15" : "bg-primary/12 text-primary")}>{me.name.charAt(0)}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{me.name}</span><span className={cx("block text-xs", dark ? "opacity-60" : "text-muted")}>{me.role ?? tr("Platform admin")}</span></span>
      <button type="button" onClick={leave} aria-label={tr("Sign out")} className={cx("grid size-9 cursor-pointer place-items-center rounded-full", dark ? "hover:bg-white/10" : "text-muted hover:bg-fg/8 hover:text-fg")}><Icon name="logout" size={18} /></button>
    </div>
  );
  const mark = <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary text-primary-fg shadow-card"><Icon name="chart" size={20} /></span>;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <nav aria-label={tr("Main")} className="platform-rail hidden p-4 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-5">
        <div className="flex items-center gap-3">
          {mark}
          <div className="min-w-0">
            <p className="truncate font-display text-base font-bold">{tr("DineFlow")}</p>
            <p className="truncate text-xs opacity-60">{tr("Platform admin")}</p>
          </div>
        </div>
        <div className="no-scrollbar -mx-1 flex-1 overflow-y-auto px-1">{links(true)}</div>
        {account(true)}
      </nav>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line/70 bg-bg/92 px-4 py-2.5 backdrop-blur lg:px-8">
          <button type="button" onClick={() => setMenuOpen(true)} aria-label={tr("Open menu")} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface lg:hidden"><Icon name="menu" /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-bold lg:hidden">{tr("DineFlow Platform")}</p>
            <p className="hidden text-sm font-semibold lg:block">{current?.label ?? tr("DineFlow")}</p>
          </div>
          <Bell />
          <button type="button" onClick={() => setTheme(setMode(theme, theme.mode === "dark" ? "light" : "dark"))} aria-label={theme.mode === "dark" ? tr("Switch to light mode") : tr("Switch to dark mode")}
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface text-lg">{theme.mode === "dark" ? "☀" : "☾"}</button>
          <button type="button" onClick={() => setLookOpen(true)} aria-label={tr("Appearance")} className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface"><Icon name="settings" size={18} /></button>
          <LangSwitch />
        </header>
        <Sheet open={lookOpen} onClose={() => setLookOpen(false)} title={tr("Appearance")} side="center">
          <ThemePanel />
        </Sheet>
        <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={tr("Menu")} side="center">
          <div className="grid gap-4">{links(false)}{account(false)}</div>
        </Sheet>

        <main className="mx-auto w-full max-w-[100rem] min-w-0 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-10">
          <PermissionProvider value={me.permissions}><Routes>
            {allowed("overview.view") && <Route path="/" element={<Overview />} />}
            {allowed("restaurants.view") && <Route path="/restaurants" element={<Restaurants />} />}
            {allowed("restaurants.view") && <Route path="/restaurants/:id" element={<RestaurantPage />} />}
            {allowed("plans.view") && <Route path="/subscriptions" element={<Subscriptions />} />}
            {allowed("plans.view") && <Route path="/plans" element={<Plans />} />}
            {allowed("payments.view") && <Route path="/invoices" element={<Invoices />} />}
            {allowed("finance.view") && <Route path="/finance" element={<Finance />} />}
            {allowed("finance.view") && <Route path="/accounts" element={<Accounts />} />}
            {(allowed("support.view") || allowed("requests.view")) && <Route path="/support/:tab?/:id?" element={<SupportCenter />} />}
            {allowed("reports.view") && <Route path="/profit" element={<ProfitLoss />} />}
            {allowed("shareholders.view") && <Route path="/shareholders" element={<Equity />} />}
            {allowed("messaging.view") && <Route path="/messaging" element={<Messaging />} />}
            {allowed("monitoring.view") && <Route path="/monitoring" element={<Monitoring />} />}
            {allowed("usage.view") && <Route path="/usage" element={<Usage />} />}
            {allowed("ai.manage") && <Route path="/ai" element={<Ai />} />}
            {allowed("settings.manage") && <Route path="/settings" element={<Settings />} />}
            {allowed("audit.view") && <Route path="/activity" element={<Activity />} />}
            {allowed("admins.manage") && <Route path="/access" element={<Access />} />}
            <Route path="*" element={NAV[0] ? <Navigate to={NAV[0].to} replace /> : <Empty icon="box">{tr("Your role has no access yet. Ask a super admin to give it permissions.")}</Empty>} />
          </Routes></PermissionProvider>
        </main>
      </div>

      <nav aria-label={tr("Shortcuts")} style={{ gridTemplateColumns: `repeat(${Math.max(Math.min(NAV.length, 5), 1)}, minmax(0, 1fr))` }} className="fixed inset-x-0 bottom-0 z-20 grid border-t border-line/70 bg-surface/95 shadow-pop pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.slice(0, 5).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx("flex flex-col items-center gap-1 py-2.5 text-[0.7rem]", isActive ? "font-semibold text-primary" : "text-muted")}>
            <Icon name={n.icon} />{n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
