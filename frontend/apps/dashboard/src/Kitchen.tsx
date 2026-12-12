import { Badge, Button, Card, Icon, cx, useToast, type IconName } from "@dineflow/ui";
import { formatMoney, transitions, type MockOrder, type OrderStatus } from "@dineflow/mocks";

const columns: OrderStatus[] = ["New", "Accepted", "Preparing", "Ready", "Served"];
const tone: Record<string, "primary" | "warning" | "success" | "neutral"> = { New: "primary", Accepted: "neutral", Preparing: "warning", Ready: "success", Served: "neutral" };
const tint: Record<string, string> = { New: "df-tint-primary", Accepted: "df-tint-secondary", Preparing: "df-tint-accent", Ready: "df-tint-success", Served: "df-tint-primary" };
const verb: Partial<Record<OrderStatus, string>> = { New: "Accept", Accepted: "Prepare", Preparing: "Mark ready", Ready: "Mark served" };
const total = (o: MockOrder) => o.items.reduce((n, i) => n + i.qty * i.price, 0);
const minutes = (o: MockOrder) => Math.max(1, Math.round((Date.now() - o.placedAt) / 60000));

export function Kitchen({ orders, setOrders }: { orders: MockOrder[]; setOrders: (f: (o: MockOrder[]) => MockOrder[]) => void }) {
  const toast = useToast();
  const open = orders.filter((o) => o.status !== "Completed" && o.status !== "Cancelled");
  const waiting = open.filter((o) => o.status !== "Served");

  function move(o: MockOrder, to: OrderStatus) {
    // Mirror of the backend state machine: illegal moves are rejected.
    if (!transitions[o.status].includes(to)) return toast(`Can't move ${o.status} to ${to}`);
    setOrders((all) => all.map((x) => (x.id === o.id ? { ...x, status: to } : x)));
    toast(`${o.number} → ${to}`);
  }

  return (
    <section aria-labelledby="orders-h">
      <h1 id="orders-h" className="text-3xl">Live orders</h1>
      <p className="mb-5 text-sm text-muted">Mock data. Order status and payment status are tracked separately.</p>

      <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon="orders" label="Open orders" value={String(open.length)} />
        <Stat icon="table" label="Tables seated" value={String(new Set(open.map((o) => o.table)).size)} />
        <Stat icon="clock" label="Longest wait" value={waiting.length ? `${Math.max(...waiting.map(minutes))} min` : "None"} />
        <Stat icon="bill" label="Unpaid items" value={formatMoney(open.reduce((n, o) => n + total(o), 0))} />
      </dl>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {columns.map((col) => {
          const list = orders.filter((o) => o.status === col);
          return (
            <div key={col} className={cx("rounded-lg border border-line p-2", tint[col])}>
              <h2 className="mb-2 flex items-center justify-between px-2 pt-1 text-sm">{col}<Badge tone={tone[col]} className="bg-surface">{list.length}</Badge></h2>
              <div className="grid content-start gap-2">
                {list.length === 0 && <p className="px-2 py-4 text-center text-xs text-muted">Nothing here</p>}
                {list.map((o) => (
                  <Card key={o.id} className="df-pop p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-lg font-bold">{o.table}</span>
                      <span className="inline-flex items-center gap-1 text-xs text-muted"><Icon name="clock" size={12} />{minutes(o)}m · {o.number}</span>
                    </div>
                    <ul className="my-2 grid gap-1 text-sm">
                      {o.items.map((i, k) => <li key={k}><b>{i.qty}×</b> {i.name}{i.note && <span className="block text-xs font-semibold text-warning">{i.note}</span>}</li>)}
                    </ul>
                    <div className="mb-2 flex items-center justify-between text-xs text-muted"><span className="font-semibold text-fg">{formatMoney(total(o))}</span>{o.payment}</div>
                    <div className="flex gap-2">
                      {verb[col] && <Button size="sm" className="flex-1" onClick={() => move(o, transitions[o.status].find((t) => t !== "Cancelled")!)}>{verb[col]}</Button>}
                      {(col === "New" || col === "Accepted") && <Button size="sm" variant="ghost" onClick={() => move(o, "Cancelled")} aria-label={`Reject ${o.number}`}><Icon name="close" size={14} /></Button>}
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

function Stat({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <Card glass className="flex items-center gap-3 p-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary/12 text-primary"><Icon name={icon} /></span>
      <div className="min-w-0">
        <dt className="truncate text-xs text-muted">{label}</dt>
        <dd className="truncate font-display text-xl font-bold tabular-nums">{value}</dd>
      </div>
    </Card>
  );
}
