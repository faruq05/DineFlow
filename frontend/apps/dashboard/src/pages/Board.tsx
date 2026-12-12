/** The kitchen display and the order pipeline: two views of the same live orders. */
import { formatMoney, type OrderStatus } from "@dineflow/mocks";
import { Badge, Button, Card, Icon, cx } from "@dineflow/ui";
import { api, type ApiOrder } from "../api";
import { Empty, PageHeader, clock, minutesSince, tableNo, useAction } from "../kit";

interface Props { orders: ApiOrder[]; refresh: () => Promise<unknown> }

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  New: { to: "Accepted", label: "Accept order" },
  Accepted: { to: "Preparing", label: "Start preparing" },
  Preparing: { to: "Ready", label: "Mark ready" },
  Ready: { to: "Served", label: "Mark served" },
};

function useMove(refresh: Props["refresh"]) {
  const { run, busy } = useAction();
  const move = (o: ApiOrder, to: OrderStatus) => void run(async () => {
    try {
      await api(`/dashboard/orders/${o.id}/status`, { method: "PATCH", body: { status: to } });
    } finally {
      await refresh(); // also shows what another screen changed meanwhile
    }
  }, `${o.number} → ${to}`);
  return { move, busy };
}

function Items({ order }: { order: ApiOrder }) {
  return (
    <ul className="grid gap-1.5 text-sm">
      {order.items.map((i, k) => (
        <li key={k}>
          <span className="df-price mr-1">{i.qty}×</span>{i.name}
          {i.choices.length > 0 && <span className="block text-xs text-muted">{i.choices.map((c) => c.label).join(", ")}</span>}
          {i.note && <span className="block text-xs font-semibold text-warning">Note: {i.note}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Kitchen display: oldest ticket first, large type, one button each. */
export function Kitchen({ orders, refresh }: Props) {
  const { move, busy } = useMove(refresh);
  const tickets = orders.filter((o) => ["New", "Accepted", "Preparing", "Ready"].includes(o.status)).sort((a, b) => Date.parse(a.placed_at) - Date.parse(b.placed_at));
  return (
    <section>
      <PageHeader title="Kitchen display" subtitle={`${tickets.length} active ${tickets.length === 1 ? "ticket" : "tickets"} · oldest first`} />
      {tickets.length === 0 && <Empty icon="flame">No tickets. New orders appear here by themselves.</Empty>}
      <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {tickets.map((o) => {
          const age = minutesSince(o.placed_at);
          const next = NEXT[o.status]!;
          return (
            <Card key={o.id} className={cx("df-pop grid gap-3 p-4", age >= 15 ? "border-danger" : o.status === "Preparing" && "border-primary")}>
              <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
                <div>
                  <h2 className="text-xl">Table {tableNo(o.table)}</h2>
                  <p className="font-mono text-xs text-muted">{o.number} · {clock(o.placed_at)}</p>
                </div>
                <div className="grid justify-items-end gap-1">
                  <span className={cx("df-price rounded-full px-2.5 py-1 text-sm", age >= 15 ? "bg-danger/15 text-danger" : "bg-low")}>{age} min</span>
                  <Badge tone={o.status === "Ready" ? "success" : o.status === "New" ? "primary" : "neutral"}>{o.status}</Badge>
                </div>
              </div>
              <Items order={o} />
              <Button size="lg" block disabled={busy} variant={o.status === "Accepted" ? "secondary" : "primary"} onClick={() => move(o, next.to)}>{next.label}</Button>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

const COLUMNS: { title: string; statuses: OrderStatus[] }[] = [
  { title: "Submitted", statuses: ["New"] },
  { title: "Accepted", statuses: ["Accepted"] },
  { title: "Preparing", statuses: ["Preparing", "Ready"] },
  { title: "Served", statuses: ["Served"] },
];

/** Front-of-house pipeline. Dine-in only. */
export function Pipeline({ orders, refresh, onSettle }: Props & { onSettle: () => void }) {
  const { move, busy } = useMove(refresh);
  return (
    <section>
      <PageHeader title="Order tracking" subtitle="Submitted → Accepted → Preparing → Served · payment is tracked separately" />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => col.statuses.includes(o.status));
          return (
            <div key={col.title} className="rounded-lg border border-line bg-low p-2">
              <h2 className="flex items-center justify-between px-2 py-1 text-sm">{col.title}<Badge>{list.length}</Badge></h2>
              <div className="grid content-start gap-2">
                {list.length === 0 && <p className="px-2 py-6 text-center text-xs text-muted">Nothing here</p>}
                {list.map((o) => (
                  <Card key={o.id} className="df-pop grid gap-2 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-lg font-bold">Table {tableNo(o.table)}</span>
                      <span className="font-mono text-xs text-muted">{o.number}</span>
                    </div>
                    <p className="text-sm">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span className="inline-flex items-center gap-1"><Icon name="clock" size={12} />{minutesSince(o.placed_at)} min{o.status === "Ready" && " · ready"}</span>
                      <span className="df-price text-fg">{formatMoney(o.totals.total)} · {o.payment_status}</span>
                    </div>
                    <div className="flex gap-2">
                      {NEXT[o.status]
                        ? <Button size="sm" className="flex-1" disabled={busy} onClick={() => move(o, NEXT[o.status]!.to)}>{NEXT[o.status]!.label}</Button>
                        : <Button size="sm" variant="outline" className="flex-1" onClick={onSettle}>Go to settle</Button>}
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
