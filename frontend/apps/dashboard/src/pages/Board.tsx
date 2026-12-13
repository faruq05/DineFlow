import { tr } from "@dineflow/i18n";
/** The kitchen display and the order pipeline: two views of the same live orders. */
import { formatMoney, type OrderStatus } from "@dineflow/mocks";
import { Badge, Button, Card, Icon, cx } from "@dineflow/ui";
import { api, type ApiOrder } from "../api";
import { DishThumb, Empty, PageHeader, Stat, Stats, clock, minutesSince, tableNo, useAction, useDishes } from "../kit";

interface Props { orders: ApiOrder[]; refresh: () => Promise<unknown> }

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  New: { to: "Accepted", label: tr("Accept order") },
  Accepted: { to: "Preparing", label: tr("Start preparing") },
  Preparing: { to: "Ready", label: tr("Mark ready") },
  Ready: { to: "Served", label: tr("Mark served") },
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

function Items({ order, dishes }: { order: ApiOrder; dishes: ReturnType<typeof useDishes> }) {
  return (
    <ul className="grid content-start gap-2.5 text-sm">
      {order.items.map((i, k) => (
        <li key={k} className="flex items-center gap-3">
          <DishThumb dish={dishes.get(i.name)} className="size-11" />
          <span className="min-w-0">
          <span className="df-price mr-1">{i.qty}×</span>{i.name}
          {i.choices.length > 0 && <span className="block text-xs text-muted">{i.choices.map((c) => c.label).join(", ")}</span>}
          {i.note && <span className="block text-xs font-semibold text-warning">{tr("Note:")}{" "}{i.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Kitchen display: oldest ticket first, large type, one button each. */
export function Kitchen({ orders, refresh }: Props) {
  const { move, busy } = useMove(refresh);
  const dishes = useDishes();
  const tickets = orders.filter((o) => ["New", "Accepted", "Preparing", "Ready"].includes(o.status)).sort((a, b) => Date.parse(a.placed_at) - Date.parse(b.placed_at));
  return (
    <section>
      <PageHeader title={tr("Kitchen display")} subtitle={tr("{0} active {1} · oldest first", tickets.length, tr(tickets.length === 1 ? "ticket" : "tickets"))} />
      <Stats>
        <Stat icon="orders" label={tr("New")} value={String(tickets.filter((o) => o.status === "New").length)} hint={tr("Waiting to be accepted")} />
        <Stat icon="flame" tone="accent" label={tr("Cooking")} value={String(tickets.filter((o) => ["Accepted", "Preparing"].includes(o.status)).length)} />
        <Stat icon="check" tone="success" label={tr("Ready")} value={String(tickets.filter((o) => o.status === "Ready").length)} hint={tr("Waiting for a server")} />
        <Stat icon="clock" tone="danger" label={tr("Over 15 minutes")} value={String(tickets.filter((o) => minutesSince(o.placed_at) >= 15).length)} />
      </Stats>
      {tickets.length === 0 && <Empty icon="flame">{tr("No tickets. New orders appear here by themselves.")}</Empty>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {tickets.map((o) => {
          const age = minutesSince(o.placed_at);
          const next = NEXT[o.status]!;
          return (
            <Card key={o.id} className={cx("df-pop flex flex-col gap-3 overflow-hidden p-4 pt-0", age >= 15 && "border-danger")}>
              <div className={cx("-mx-4 flex items-start justify-between gap-2 border-b border-line px-4 py-3", age >= 15 ? "bg-danger/10" : o.status === "Ready" ? "df-tint-success" : o.status === "New" ? "df-tint-primary" : "df-tint-accent")}>
                <div>
                  <h2 className="text-xl">{tr("Table")}{" "}{tableNo(o.table)}</h2>
                  <p className="font-mono text-xs text-muted">{o.number} · {clock(o.placed_at)}</p>
                </div>
                <div className="grid justify-items-end gap-1">
                  <span className={cx("df-price rounded-full bg-surface px-2.5 py-1 text-sm", age >= 15 && "text-danger")}>{age}{" "}{tr("min")}</span>
                  <Badge tone={o.status === "Ready" ? "success" : o.status === "New" ? "primary" : "neutral"}>{tr(o.status)}</Badge>
                </div>
              </div>
              <div className="max-h-80 flex-1 overflow-y-auto"><Items order={o} dishes={dishes} /></div>
              <Button size="lg" block disabled={busy} variant={o.status === "Accepted" ? "secondary" : "primary"} onClick={() => move(o, next.to)}>{next.label}</Button>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

const COLUMNS: { title: string; statuses: OrderStatus[]; tint: string }[] = [
  { title: tr("Submitted"), tint: "df-tint-primary", statuses: ["New"] },
  { title: tr("Accepted"), tint: "df-tint-accent", statuses: ["Accepted"] },
  { title: tr("Preparing"), tint: "df-tint-accent", statuses: ["Preparing", "Ready"] },
  { title: tr("Served"), tint: "df-tint-success", statuses: ["Served"] },
];

/** Front-of-house pipeline. Dine-in only. */
export function Pipeline({ orders, refresh, onSettle }: Props & { onSettle: () => void }) {
  const { move, busy } = useMove(refresh);
  return (
    <section>
      <PageHeader title={tr("Order tracking")} subtitle={tr("Submitted → Accepted → Preparing → Served · payment is tracked separately")} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => col.statuses.includes(o.status));
          return (
            <div key={col.title} className="flex flex-col gap-2 rounded-lg border border-line bg-low p-2">
              <h2 className={cx("flex items-center justify-between rounded-md px-3 py-2 text-sm", col.tint)}>{col.title}<Badge>{list.length}</Badge></h2>
              <div className="grid content-start gap-2">
                {list.length === 0 && <p className="px-2 py-6 text-center text-xs text-muted">{tr("Nothing here")}</p>}
                {list.map((o) => (
                  <Card key={o.id} className="df-pop grid gap-2 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-lg font-bold">{tr("Table")}{" "}{tableNo(o.table)}</span>
                      <span className="font-mono text-xs text-muted">{o.number}</span>
                    </div>
                    <p className="line-clamp-4 text-sm">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span className="inline-flex items-center gap-1"><Icon name="clock" size={12} />{minutesSince(o.placed_at)}{" "}{tr("min")}{o.status === "Ready" && tr(" · ready")}</span>
                      <span className="df-price text-fg">{formatMoney(o.totals.total)} · {o.payment_status}</span>
                    </div>
                    <div className="flex gap-2">
                      {NEXT[o.status]
                        ? <Button size="sm" className="flex-1" disabled={busy} onClick={() => move(o, NEXT[o.status]!.to)}>{NEXT[o.status]!.label}</Button>
                        : <Button size="sm" variant="outline" className="flex-1" onClick={onSettle}>{tr("Go to settle")}</Button>}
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
