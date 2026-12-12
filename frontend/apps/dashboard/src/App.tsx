import { useState } from "react";
import { BrowserRouter, NavLink, Route, Routes, Navigate } from "react-router-dom";
import { restaurant, seedOrders, type MockOrder } from "@dineflow/mocks";
import { AppBackdrop, Badge, ThemeDrawer, cx } from "@dineflow/ui";
import { Kitchen } from "./Kitchen";
import { Bills } from "./Bills";
import { Branding } from "./Branding";

const nav = [
  { to: "/orders", label: "Orders", icon: "🍳" },
  { to: "/bills", label: "Bills", icon: "🧾" },
  { to: "/branding", label: "Branding", icon: "🎨" },
];

export function App() {
  const [orders, setOrders] = useState<MockOrder[]>(seedOrders);
  const active = orders.filter((o) => o.status !== "Completed" && o.status !== "Cancelled").length;
  return (
    <BrowserRouter>
      <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
        <AppBackdrop />
        <nav aria-label="Main" className="df-glass fixed inset-x-0 bottom-0 z-30 flex items-center justify-around p-2 md:static md:block md:rounded-none md:border-y-0 md:border-l-0 md:p-4">
          <div className="mb-6 hidden md:block">
            <p className="text-lg font-semibold">DineFlow</p>
            <p className="text-xs text-muted">{restaurant.name} · {restaurant.branch}</p>
          </div>
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => cx(
              "flex flex-col items-center gap-0.5 rounded-md px-4 py-2 text-xs md:mb-1 md:flex-row md:gap-3 md:text-sm",
              isActive ? "bg-primary/15 text-primary font-medium" : "text-muted hover:text-fg hover:bg-fg/8")}>
              <span aria-hidden className="text-base">{n.icon}</span>{n.label}
              {n.to === "/orders" && active > 0 && <Badge tone="primary" className="md:ml-auto">{active}</Badge>}
            </NavLink>
          ))}
          <div className="md:mt-6"><ThemeDrawer showLabel /></div>
        </nav>
        <main className="p-4 pb-24 md:p-8">
          <Routes>
            <Route path="/" element={<Navigate to="/orders" replace />} />
            <Route path="/orders" element={<Kitchen orders={orders} setOrders={setOrders} />} />
            <Route path="/bills" element={<Bills orders={orders} setOrders={setOrders} />} />
            <Route path="/branding" element={<Branding />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
