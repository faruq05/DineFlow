import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, NavLink, Route, Routes, Navigate, useNavigate } from "react-router-dom";
import { restaurant, type MockOrder, type OrderStatus } from "@dineflow/mocks";
import { defaultTheme, mergeTheme, useTheme, type ThemePatch } from "@dineflow/theme";
import { AppBackdrop, Assistant, Badge, Button, Icon, ThemeDrawer, cx, type IconName } from "@dineflow/ui";
import { Kitchen } from "./Kitchen";
import { Bills } from "./Bills";
import { Branding, type Settings } from "./Branding";
import { Login } from "./Login";
import { Tables } from "./Tables";
import { api, ApiError, session, toOrder, type ApiOrder } from "./api";
import { staffReply } from "./brain";

const nav: { to: string; label: string; icon: IconName }[] = [
  { to: "/orders", label: "Orders", icon: "orders" },
  { to: "/bills", label: "Bills", icon: "bill" },
  { to: "/tables", label: "Tables", icon: "table" },
  { to: "/branding", label: "Branding", icon: "palette" },
];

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
  const { setTheme } = useTheme();
  const [orders, setOrders] = useState<MockOrder[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [role, setRole] = useState("");
  const [offline, setOffline] = useState(false);
  const signOut = useRef(onSignOut);
  signOut.current = onSignOut;

  const applySettings = useCallback((s: Settings) => {
    // Money formatting and bill estimates read this object; fill it from the restaurant's own settings.
    Object.assign(restaurant, { name: s.name, currency: s.currency, locale: s.locale === "bn" ? "bn-BD" : "en-BD", serviceChargeBps: s.service_charge_bps, taxBps: s.tax_bps });
    setSettings(s);
  }, []);

  const refresh = useCallback(() => api<{ data: ApiOrder[] }>("/dashboard/orders").then(
    (r) => { setOrders(r.data.map(toOrder)); setOffline(false); },
    (e: Error) => { if (e instanceof ApiError && e.status === 401) signOut.current(); else setOffline(true); },
  ), []);

  useEffect(() => {
    api<{ user: { role: string } }>("/me").then((r) => setRole(r.user.role), () => {});
    api<{ data: Settings }>("/dashboard/settings").then((r) => {
      applySettings(r.data);
      if (r.data.theme) setTheme(mergeTheme(defaultTheme, r.data.theme as ThemePatch));
    }, () => {});
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [applySettings, refresh, setTheme]);

  async function move(o: MockOrder, to: OrderStatus) {
    try {
      await api(`/dashboard/orders/${o.id}/status`, { method: "PATCH", body: { status: to } });
    } finally {
      await refresh(); // also shows what another screen changed meanwhile
    }
  }

  const owner = role === "owner";
  const active = orders.filter((o) => o.status !== "Completed" && o.status !== "Cancelled").length;

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <AppBackdrop />
      <nav aria-label="Main" className="df-glass fixed inset-x-0 bottom-0 z-30 flex items-center justify-around p-2 md:sticky md:top-0 md:block md:h-dvh md:rounded-none md:border-y-0 md:border-l-0 md:p-4">
        <div className="mb-6 hidden md:block">
          <p className="text-lg font-semibold">DineFlow</p>
          <p className="text-xs text-muted">{settings?.name}</p>
          {offline && <p role="alert" className="text-xs text-danger">Connection lost. Retrying…</p>}
        </div>
        {nav.filter((n) => owner || n.to !== "/branding").map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => cx(
            "flex flex-col items-center gap-0.5 rounded-md px-4 py-2 text-xs md:mb-1 md:flex-row md:gap-3 md:text-sm",
            isActive ? "bg-primary/15 text-primary font-medium" : "text-muted hover:text-fg hover:bg-fg/8")}>
            <Icon name={n.icon} size={18} />{n.label}
            {n.to === "/orders" && active > 0 && <Badge tone="primary" className="md:ml-auto">{active}</Badge>}
          </NavLink>
        ))}
        <div className="flex gap-2 md:mt-6 md:grid"><ThemeDrawer showLabel /><Button size="sm" variant="ghost" onClick={() => { void api("/auth/logout", { method: "POST" }).catch(() => {}); onSignOut(); }}>Sign out</Button></div>
      </nav>
      <main className="min-w-0 p-4 pb-28 md:p-8">
        <Routes>
          <Route path="/" element={<Navigate to="/orders" replace />} />
          <Route path="/orders" element={<Kitchen orders={orders} onMove={move} />} />
          <Route path="/bills" element={<Bills orders={orders} />} />
          <Route path="/tables" element={<Tables owner={owner} />} />
          <Route path="/branding" element={owner && settings ? <Branding settings={settings} onSaved={applySettings} /> : <p className="text-sm text-muted">Only the owner can change branding.</p>} />
        </Routes>
      </main>
      <Assistant title="Service assistant" note="Demo assistant · reads the live orders, changes nothing" storageKey="dineflow.dashboard.assistant"
        greeting={<>Ask about <span className="text-primary">orders or a table.</span></>} placeholder="Try “Table 4”"
        quickStarts={[
          { icon: "clock", label: "Who is waiting longest?", prompt: "Who is waiting longest?" },
          { icon: "bill", label: "Unpaid bills", prompt: "Summary of unpaid bills" },
          { icon: "table", label: "Table 4", prompt: "Table 4" },
          { icon: "orders", label: "Open orders", prompt: "What orders are open?" },
        ]}
        respond={(p) => staffReply(p, orders, go)} />
    </div>
  );
}
