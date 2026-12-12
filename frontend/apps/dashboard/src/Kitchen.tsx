import { Badge, Button, Card, useToast } from "@dineflow/ui";
import { formatMoney, transitions, type MockOrder, type OrderStatus } from "@dineflow/mocks";

const columns: OrderStatus[] = ["New", "Accepted", "Preparing", "Ready", "Served"];
const tone: Record<string, "primary" | "warning" | "success" | "neutral"> = { New: "primary", Accepted: "neutral", Preparing: "warning", Ready: "success", Served: "neutral" };
const verb: Partial<Record<OrderStatus, string>> = { New: "Accept", Accepted: "Prepare", Preparing: "Mark ready", Ready: "Mark served" };

export function Kitchen({ orders, setOrders }: { orders: MockOrder[]; setOrders: (f: (o: MockOrder[]) => MockOrder[]) => void }) {
  const toast = useToast();

  function move(o: MockOrder, to: OrderStatus) {
    // Mirror of the backend state machine: illegal moves are rejected.
    if (!transitions[o.status].includes(to)) return toast(`Can't move ${o.status} to ${to}`);
    setOrders((all) => all.map((x) => (x.id === o.id ? { ...x, status: to } : x)));
    toast(`${o.number} → ${to}`);
  }

  return (
    <section aria-labelledby="orders-h">
      <h1 id="orders-h" className="text-2xl">Live orders</h1>
      <p className="mb-6 text-sm text-muted">Mock data. Order status and payment status are tracked separately.</p>
      <div className="grid gap-4 md:grid-cols-5">
        {columns.map((col) => {
          const list = orders.filter((o) => o.status === col);
          return (
            <div key={col} className="rounded-lg bg-line/30 p-2">
              <h2 className="mb-2 flex items-center justify-between px-2 pt-1 text-sm">{col}<Badge tone={tone[col]}>{list.length}</Badge></h2>
              <div className="grid content-start gap-2">
                {list.length === 0 && <p className="px-2 py-4 text-center text-xs text-muted">Nothing here</p>}
                {list.map((o) => (
                  <Card key={o.id} className="df-pop p-3">
                    <div className="flex items-center justify-between"><span className="font-semibold">{o.table}</span><span className="text-xs text-muted">{o.number} · {Math.max(1, Math.round((Date.now() - o.placedAt) / 60000))}m</span></div>
                    <ul className="my-2 grid gap-0.5 text-sm">
                      {o.items.map((i, k) => <li key={k}>{i.qty}× {i.name}{i.note && <span className="block text-xs text-warning">{i.note}</span>}</li>)}
                    </ul>
                    <p className="mb-2 text-xs text-muted">{formatMoney(o.items.reduce((n, i) => n + i.qty * i.price, 0))} · {o.payment}</p>
                    <div className="flex gap-2">
                      {verb[col] && <Button size="sm" className="flex-1" onClick={() => move(o, transitions[o.status].find((t) => t !== "Cancelled")!)}>{verb[col]}</Button>}
                      {(col === "New" || col === "Accepted") && <Button size="sm" variant="ghost" onClick={() => move(o, "Cancelled")} aria-label={`Reject ${o.number}`}>✕</Button>}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
