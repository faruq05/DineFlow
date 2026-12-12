import { useState } from "react";
import { BrowserRouter, NavLink, Route, Routes, Navigate, useNavigate } from "react-router-dom";
import { restaurant, seedOrders, type MockOrder } from "@dineflow/mocks";
import { AppBackdrop, Assistant, Badge, Icon, ThemeDrawer, cx, type IconName } from "@dineflow/ui";
import { Kitchen } from "./Kitchen";
import { Bills } from "./Bills";
import { Branding } from "./Branding";
import { staffReply } from "./brain";

const nav: { to: string; label: string; icon: IconName }[] = [
  { to: "/orders", label: "Orders", icon: "orders" },
  { to: "/bills", label: "Bills", icon: "bill" },
  { to: "/branding", label: "Branding", icon: "palette" },
];

export function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}

function Shell() {
  const go = useNavigate();
  const [orders, setOrders] = useState<MockOrder[]>(seedOrders);
  const active = orders.filter((o) => o.status !== "Completed" && o.status !== "Cancelled").length;

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <AppBackdrop />
      <nav aria-label="Main" className="df-glass fixed inset-x-0 bottom-0 z-30 flex items-center justify-around p-2 md:sticky md:top-0 md:block md:h-dvh md:rounded-none md:border-y-0 md:border-l-0 md:p-4">
        <div className="mb-6 hidden md:block">
          <p className="text-lg font-semibold">DineFlow</p>
          <p className="text-xs text-muted">{restaurant.name} · {restaurant.branch}</p>
        </div>
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => cx(
            "flex flex-col items-center gap-0.5 rounded-md px-4 py-2 text-xs md:mb-1 md:flex-row md:gap-3 md:text-sm",
            isActive ? "bg-primary/15 text-primary font-medium" : "text-muted hover:text-fg hover:bg-fg/8")}>
            <Icon name={n.icon} size={18} />{n.label}
            {n.to === "/orders" && active > 0 && <Badge tone="primary" className="md:ml-auto">{active}</Badge>}
          </NavLink>
        ))}
        <div className="md:mt-6"><ThemeDrawer showLabel /></div>
      </nav>
      <main className="min-w-0 p-4 pb-28 md:p-8">
        <Routes>
          <Route path="/" element={<Navigate to="/orders" replace />} />
          <Route path="/orders" element={<Kitchen orders={orders} setOrders={setOrders} />} />
          <Route path="/bills" element={<Bills orders={orders} setOrders={setOrders} />} />
          <Route path="/branding" element={<Branding />} />
        </Routes>
      </main>
      <Assistant title="Service assistant" note="Demo mode · reads sample orders only" storageKey="dineflow.dashboard.assistant"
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
