import { tr } from "@dineflow/i18n";
/** The kitchen display and the order pipeline: two views of the same live orders. */
import { useState } from "react";
import { formatMoney, type OrderStatus } from "@dineflow/mocks";
import { Badge, Button, Card, Icon, cx, useToast } from "@dineflow/ui";
import { api, type ApiOrder } from "../api";
import { DishThumb, Empty, PageHeader, Stat, Stats, clock, minutesSince, tableNo, useAction, useDishes } from "../kit";
import { DishLine, type DishItem } from "./DishControls";
import { OrderDetails } from "./OrderDetails";
import { useCardDrag } from "./useCardDrag";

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

/** Moves one dish, or some of its units, to the next stage. The order follows its dishes on the server. */
function useDishMove(refresh: Props["refresh"]) {
  const { run, busy } = useAction();
  const move = (o: ApiOrder, item: DishItem, to: "preparing" | "ready" | "served", qty: number) => void run(async () => {
    try {
      await api(`/dashboard/orders/${o.id}/items/${item.id}`, { method: "PATCH", body: { to, qty } });
    } finally {
      await refresh();
    }
  }, `${item.name} → ${to}`);
  return { move, busy };
}

function Items({ order, dishes, busy, onDish }: { order: ApiOrder; dishes: ReturnType<typeof useDishes>; busy: boolean; onDish: (item: DishItem, to: "preparing" | "ready" | "served", qty: number) => void }) {
  return (
    <ul className="grid content-start gap-3 text-sm">
      {order.items.map((i) => (
        <li key={i.id} className="grid gap-1.5">
          <div className="flex items-center gap-3">
            <DishThumb dish={dishes.get(i.name)} className="size-11" />
            <span className="min-w-0">
              <span className="df-price mr-1">{i.qty}×</span>{i.name}
              {i.choices.length > 0 && <span className="block text-xs text-muted">{i.choices.map((c) => c.label).join(", ")}</span>}
              {i.note && <span className="block text-xs font-semibold text-warning">{tr("Note:")}{" "}{i.note}</span>}
            </span>
          </div>
          <DishLine item={i} busy={busy} onDish={onDish} />
        </li>
      ))}
    </ul>
  );
}

/** Kitchen display: oldest ticket first, large type, one button each. */
export function Kitchen({ orders, refresh }: Props) {
  const { move, busy } = useMove(refresh);
  const dishMove = useDishMove(refresh);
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
              <div className="max-h-80 flex-1 overflow-y-auto">
                <Items order={o} dishes={dishes} busy={dishMove.busy} onDish={(item, to, qty) => dishMove.move(o, item, to, qty)} />
              </div>
              <Button size="lg" block disabled={busy} variant={o.status === "Accepted" ? "secondary" : "primary"} onClick={() => move(o, next.to)}>{next.label}</Button>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

const COLUMNS: { status: OrderStatus; title: string; tint: string }[] = [
  { status: "New", title: tr("Submitted"), tint: "df-tint-primary" },
  { status: "Accepted", title: tr("Accepted"), tint: "df-tint-accent" },
  { status: "Preparing", title: tr("Preparing"), tint: "df-tint-accent" },
  { status: "Ready", title: tr("Ready"), tint: "df-tint-success" },
  { status: "Served", title: tr("Served"), tint: "df-tint-success" },
];

/** Front-of-house pipeline: one board, one column per status. Dine-in only. */
export function Pipeline({ orders, refresh, onSettle }: Props & { onSettle: () => void }) {
  const { move, busy } = useMove(refresh);
  const dishMove = useDishMove(refresh);
  const toast = useToast();
  const dishes = useDishes();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = orders.find((o) => o.id === openId) ?? null;
  const { drag, press } = useCardDrag((id, column) => {
    const o = orders.find((x) => x.id === id);
    if (!o || o.status === column) return;
    // The server only allows the next step; say so instead of failing quietly.
    if (NEXT[o.status]?.to !== column) return toast(tr("An order moves one step forward at a time."));
    move(o, column as OrderStatus);
  }, setOpenId);
  const dragged = orders.find((o) => o.id === drag?.id);
  const target = dragged ? NEXT[dragged.status]?.to : undefined;

  const face = (o: ApiOrder) => (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-base font-bold">{tr("Table")}{" "}{tableNo(o.table)}</span>
        <span className="font-mono text-xs text-muted">{o.number}</span>
      </div>
      <p className="line-clamp-3 text-sm">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
      {o.items.some((i) => i.progress.ready > i.progress.served) && (
        <p className="text-xs font-semibold text-success">{tr("Ready to serve")}: {o.items.filter((i) => i.progress.ready > i.progress.served).map((i) => `${i.progress.ready - i.progress.served}× ${i.name}`).join(", ")}</p>
      )}
      {o.items.some((i) => i.note) && (
        <p className="line-clamp-2 rounded-sm border border-warning bg-warning/15 px-2 py-1 text-xs font-semibold text-warning">{tr("Note:")}{" "}{o.items.map((i) => i.note).filter(Boolean).join(" · ")}</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1"><Icon name="clock" size={12} />{minutesSince(o.placed_at)}{" "}{tr("min")}</span>
        <span className="df-price text-fg">{formatMoney(o.totals.total)} · {tr(o.payment_status)}</span>
      </div>
    </>
  );

  return (
    <section>
      <PageHeader title={tr("Order tracking")} subtitle={tr("Drag a card to the next step, or tap it for details")} />
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h2 className="text-base">{tr("All orders")}</h2>
          <Badge>{orders.length}</Badge>
        </div>
        <div className="grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {COLUMNS.map((col) => {
            const list = orders.filter((o) => o.status === col.status);
            return (
              <section key={col.status} data-drop={col.status} aria-label={col.title}
                className={cx("flex min-w-0 flex-col gap-2 bg-surface p-2 transition sm:min-h-72 sm:last:col-span-2 xl:min-h-96 xl:last:col-span-1", target === col.status && "ring-2 ring-inset ring-primary",
                  drag?.over === col.status && target === col.status && "bg-primary/15!", dragged && target !== col.status && dragged.status !== col.status && "opacity-50")}>
                <h3 className={cx("flex items-center justify-between rounded-md px-3 py-2 text-sm", col.tint)}>{col.title}<Badge>{list.length}</Badge></h3>
                {list.length === 0 && <p className="px-2 py-4 text-center text-xs text-muted">{target === col.status ? tr("Drop here") : tr("Nothing here")}</p>}
                {list.map((o) => (
                  <article key={o.id} data-card aria-label={tr("Order {0}", o.number)} onPointerDown={(e) => press(e, o.id, false)}
                    className={cx("df-card df-pop relative grid cursor-grab select-none gap-2 p-3", drag?.id === o.id && "opacity-30")}>
                    {face(o)}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" data-action onClick={() => setOpenId(o.id)} className="h-8 shrink-0 cursor-pointer rounded-md border border-line px-2 text-xs font-medium hover:border-primary">{tr("Details")}</button>
                      {NEXT[o.status]
                        ? <Button data-action size="sm" className="min-w-0 flex-1 px-2!" disabled={busy} onClick={() => move(o, NEXT[o.status]!.to)}>{NEXT[o.status]!.label}</Button>
                        : <Button data-action size="sm" variant="outline" className="min-w-0 flex-1 px-2!" onClick={onSettle}>{tr("Go to settle")}</Button>}
                    </div>
                    {NEXT[o.status] && (
                      <span aria-hidden title={tr("Drag to move")} onPointerDown={(e) => { e.stopPropagation(); press(e, o.id, true); }}
                        className="absolute left-1/2 top-0 h-4 w-16 -translate-x-1/2 cursor-grab touch-none before:mx-auto before:mt-1.5 before:block before:h-1 before:w-10 before:rounded-full before:bg-line" />
                    )}
                  </article>
                ))}
              </section>
            );
          })}
        </div>
      </Card>
      {drag && dragged && (
        <div aria-hidden className="df-card pointer-events-none fixed z-50 grid rotate-2 gap-2 p-3 shadow-pop" style={{ left: drag.x, top: drag.y, width: drag.width }}>{face(dragged)}</div>
      )}
      <OrderDetails order={open} dishes={dishes} next={open ? NEXT[open.status] : undefined} busy={busy} onMove={move} onClose={() => setOpenId(null)}
        dishBusy={dishMove.busy} onDish={(item, to, qty) => open && dishMove.move(open, item, to, qty)} />
    </section>
  );
}
