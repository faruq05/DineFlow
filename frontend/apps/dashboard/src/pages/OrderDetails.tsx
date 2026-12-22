import { tr } from "@dineflow/i18n";
import { formatMoney, type OrderStatus } from "@dineflow/mocks";
import { Badge, Button, Icon, Sheet, cx } from "@dineflow/ui";
import type { ApiOrder } from "../api";
import { DishThumb, clock, minutesSince, tableNo, type useDishes } from "../kit";
import { DishLine, type DishItem } from "./DishControls";

/** Everything about one order, with the guest's requests where nobody can miss them. */
export function OrderDetails({ order, dishes, next, busy, onMove, onClose, dishBusy = false, onDish }: {
  order: ApiOrder | null; dishes: ReturnType<typeof useDishes>; next?: { to: OrderStatus; label: string }; busy: boolean;
  onMove: (o: ApiOrder, to: OrderStatus) => void; onClose: () => void;
  dishBusy?: boolean; onDish?: (item: DishItem, to: "preparing" | "ready" | "served", qty: number) => void;
}) {
  const notes = order?.items.filter((i) => i.note) ?? [];
  return (
    <Sheet open={!!order} onClose={onClose} side="right" title={order ? tr("Order {0}", order.number) : ""}
      footer={order && next && <Button block size="lg" loading={busy} onClick={() => onMove(order, next.to)}>{next.label}</Button>}>
      {order && (
        <div className="grid gap-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={order.status === "Ready" || order.status === "Served" ? "success" : "primary"}>{tr(order.status)}</Badge>
            <Badge tone={order.payment_status === "Paid" ? "success" : "warning"}>{tr(order.payment_status)}</Badge>
            <span className="text-muted">{tr("Table")}{" "}{tableNo(order.table)} · {clock(order.placed_at)} · {minutesSince(order.placed_at)}{" "}{tr("min")}</span>
          </div>

          {notes.length > 0 && (
            <section role="note" className="rounded-md border-2 border-warning bg-warning/15 p-3">
              <h3 className="mb-1 flex items-center gap-2 font-bold text-warning"><Icon name="bell" size={16} />{tr("Special instructions")}</h3>
              <ul className="grid gap-1">
                {notes.map((i, k) => <li key={k}><span className="font-semibold">{i.name}:</span>{" "}{i.note}</li>)}
              </ul>
            </section>
          )}

          <section>
            <h3 className="mb-1 font-bold">{tr("Guest")}</h3>
            <p>{order.customer?.name || tr("Not given")}</p>
            {order.customer?.phone && <a className="font-mono text-primary underline" href={`tel:${order.customer.phone}`}>{order.customer.phone}</a>}
          </section>

          <section>
            <h3 className="mb-2 font-bold">{tr("Dishes")}</h3>
            <ul className="grid gap-3">
              {order.items.map((i, k) => (
                <li key={k} className="flex gap-3">
                  <DishThumb dish={dishes.get(i.name)} className="size-12" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium"><span className="df-price mr-1">{i.qty}×</span>{i.name}</p>
                    {i.choices.map((c, n) => <p key={n} className="text-xs text-muted">{c.option ? `${c.option}: ` : ""}{c.label}</p>)}
                    {i.note && <p className="mt-1 rounded-sm bg-warning/15 px-2 py-1 text-xs font-semibold text-warning">{tr("Note:")}{" "}{i.note}</p>}
                    <div className="mt-2"><DishLine item={i} busy={dishBusy} onDish={onDish} /></div>
                  </div>
                  <span className="df-price shrink-0">{formatMoney(i.qty * i.unit_price)}</span>
                </li>
              ))}
            </ul>
          </section>

          <dl className="grid gap-1 rounded-md bg-low p-3">
            <div className="flex justify-between"><dt>{tr("Subtotal")}</dt><dd className="df-price">{formatMoney(order.totals.subtotal)}</dd></div>
            {!!order.totals.discount && <div className="flex justify-between text-success"><dt>{tr("Coupon discount")}</dt><dd className="df-price">−{formatMoney(order.totals.discount)}</dd></div>}
            {order.totals.charges.map((c) => (
              <div key={`${c.name}-${c.rate_bps}`} className="flex justify-between text-muted"><dt>{tr(c.name)} ({c.rate_bps / 100}%)</dt><dd className="df-price">{formatMoney(c.amount)}</dd></div>
            ))}
            <div className="flex justify-between border-t border-line pt-1 font-bold"><dt>{tr("Total")}</dt><dd className="df-price">{formatMoney(order.totals.total)}</dd></div>
          </dl>

          <section>
            <h3 className="mb-1 font-bold">{tr("Progress")}</h3>
            <ul className="grid gap-1">
              {order.timeline.map((t, k) => (
                <li key={k} className={cx("flex justify-between", k === order.timeline.length - 1 ? "font-medium" : "text-muted")}><span>{tr(t.status)}</span><span className="font-mono text-xs">{clock(t.at)}</span></li>
              ))}
            </ul>
          </section>

          {order.review && (
            <section className="rounded-md border border-line p-3">
              <h3 className="font-bold">{tr("Guest review")}</h3>
              <p aria-label={tr("{0} of 5 stars", order.review.rating)} className="text-lg text-warning">{"★".repeat(order.review.rating)}{"☆".repeat(5 - order.review.rating)}</p>
              {order.review.comment && <p>{order.review.comment}</p>}
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}
