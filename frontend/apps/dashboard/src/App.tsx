import { useState } from "react";
import { BrowserRouter, NavLink, Route, Routes, Navigate, useNavigate } from "react-router-dom";
import { restaurant, seedOrders, type MockOrder } from "@dineflow/mocks";
import { AppearancePanel, Assistant, Badge, Icon, cx, type IconName } from "@dineflow/ui";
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
  const [chat, setChat] = useState(false);
  const [looks, setLooks] = useState(false);
  const active = orders.filter((o) => o.status !== "Completed" && o.status !== "Cancelled").length;
  const link = "flex flex-col items-center gap-1 rounded-full px-2 py-2 text-[0.7rem] font-semibold transition md:flex-row md:gap-3 md:px-4 md:text-sm cursor-pointer";

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr] md:gap-2 md:p-3">
      <nav aria-label="Main" className="df-glass fixed inset-x-2 bottom-2 z-30 flex justify-around rounded-full p-1.5 md:sticky md:inset-auto md:top-3 md:flex md:h-[calc(100dvh-1.5rem)] md:flex-col md:justify-start md:gap-1 md:rounded-lg md:p-3">
        <div className="mb-5 hidden items-center gap-3 px-2 pt-2 md:flex">
          <span className="df-orb grid size-10 place-items-center rounded-md text-lg font-bold text-primary-fg">D</span>
          <span>
            <span className="block font-display text-lg font-bold leading-tight">DineFlow</span>
            <span className="block text-xs text-muted">{restaurant.name} · {restaurant.branch}</span>
          </span>
        </div>
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => cx(link, isActive ? "bg-primary text-primary-fg shadow-card" : "text-muted hover:bg-line/60 hover:text-fg")}>
            {({ isActive }) => (
              <>
                <Icon name={n.icon} size={18} />{n.label}
                {n.to === "/orders" && active > 0 && <span className="hidden md:ml-auto md:inline"><Badge tone={isActive ? "accent" : "primary"}>{active}</Badge></span>}
              </>
            )}
          </NavLink>
        ))}
        <button onClick={() => setLooks((v) => !v)} aria-pressed={looks} className={cx(link, "text-muted hover:bg-line/60 hover:text-fg md:mt-auto")}>
          <Icon name="palette" size={18} />Appearance
        </button>
        <button onClick={() => setChat((v) => !v)} aria-pressed={chat} className={cx(link, "text-muted hover:bg-line/60 hover:text-fg")}>
          <Icon name="spark" size={18} />Assistant
        </button>
      </nav>

      <main className="min-w-0 p-4 pb-28 md:p-6">
        <Routes>
          <Route path="/" element={<Navigate to="/orders" replace />} />
          <Route path="/orders" element={<Kitchen orders={orders} setOrders={setOrders} />} />
          <Route path="/bills" element={<Bills orders={orders} setOrders={setOrders} />} />
          <Route path="/branding" element={<Branding />} />
        </Routes>
      </main>

      <AppearancePanel open={looks} onClose={() => setLooks(false)} />
      <Assistant title="Service assistant" note="Demo · sample replies" greeting="Ask about orders or a table." storageKey="dineflow.dashboard.assistant"
        suggestions={["Who is waiting longest?", "Unpaid bills", "Table 4"]} respond={(p) => staffReply(p, orders, go)} open={chat} onOpenChange={setChat} />
    </div>
  );
}
