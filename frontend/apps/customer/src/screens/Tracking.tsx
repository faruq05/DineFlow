import { localeFor, tr } from "@dineflow/i18n";
import { useState } from "react";
import { formatMoney, restaurant, type OrderStatus } from "@dineflow/mocks";
import { Badge, Button, Icon, Photo, cx, scene, useToast } from "@dineflow/ui";
import { api } from "../api";
import { useMenu } from "../data";
import type { Orders } from "../orders";
import { BillRows, BottomBar, TopBar, useTableLabel } from "../parts";
import { FoodVisual } from "../FoodVisual";
import { PaymentDialog } from "../PaymentDialog";

const STEPS: { at: OrderStatus; title: string; detail: string }[] = [
  { at: "New", title: tr("Submitted"), detail: "Your order reached the restaurant" },
  { at: "Accepted", title: tr("Accepted"), detail: "The team has taken it on" },
  { at: "Preparing", title: tr("Preparing"), detail: "The kitchen is cooking" },
  { at: "Served", title: tr("Served"), detail: "Enjoy your meal" },
];
const STEP_OF: Record<OrderStatus, number> = { New: 0, Accepted: 1, Preparing: 2, Ready: 2, Served: 3, Completed: 3, Cancelled: 0 };
const HEADLINE: Record<OrderStatus, [string, string]> = {
  New: ["Order sent", "Waiting for the restaurant to accept it."],
  Accepted: ["Accepted", "Your order is in the queue."],
  Preparing: ["Preparing now", "The kitchen is working on your dishes."],
  Ready: ["Ready to serve", "A server is bringing it to your table."],
  Served: ["Served", "Enjoy your meal!"],
  Completed: ["All done", "Thank you for dining with us."],
  Cancelled: ["Cancelled", "Please speak to the staff."],
};
const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString(localeFor(), { hour: "numeric", minute: "2-digit" }) : "");

/** Screen 6: live order tracking. Dine-in only. */
export function Tracking({ orders, onBack, onMore }: { orders: Orders; onBack: () => void; onMore: () => void }) {
  const { token, testPayments, menu } = useMenu();
  const table = useTableLabel();
  const toast = useToast();
  const [pick, setPick] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ id: string; amount: number } | null>(null);
  const list = orders.saved.filter((s) => s.order);
  const current = list.find((s) => s.id === pick) ?? list[list.length - 1];
  const order = current?.order;

  const call = (type: "call_server" | "bill") => api(`/t/${token}/requests`, { method: "POST", body: { type } })
    .then(() => toast(type === "bill" ? tr("The bill is on its way") : tr("A server is coming over")), (e: Error) => toast(e.message));

  if (!current || !order) {
    return (
      <div>
        <TopBar title={tr("Your order")} subtitle={table} onBack={onBack} />
        <div className="df-card mx-4 mt-4 grid max-w-xl justify-items-center gap-4 overflow-hidden pb-10 text-center sm:mx-auto">
          <Photo src={scene("chef")} className="h-56 w-full" />
          <p className="text-muted">{tr("No order from this phone yet.")}</p>
          <Button onClick={onMore}>{tr("Browse the menu")}</Button>
        </div>
      </div>
    );
  }

  const step = STEP_OF[order.status];
  const [headline, detail] = HEADLINE[order.status].map((s) => tr(s)) as [string, string];
  const paid = order.payment_status === "Paid";
  const cancelled = order.status === "Cancelled";
  const totals = { ...order.totals, service: order.totals.service_charge };

  return (
    <div className="pb-28">
      <TopBar title={tr("Order {0}", order.number)} subtitle={table} onBack={onBack}
        action={<span className="inline-flex items-center gap-1.5 rounded-full bg-secondary/15 px-3 py-1.5 text-xs font-medium text-secondary"><span className="size-2 animate-pulse rounded-full bg-secondary" />{tr("Live")}</span>} />
      <main className="mx-auto grid max-w-6xl gap-4 px-4 py-4 print:block lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-8 lg:px-8 lg:py-6">
        <div className="grid gap-4 print:hidden">
          {list.length > 1 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto" role="group" aria-label={tr("Your orders")}>
              {list.map((s) => (
                <button key={s.id} type="button" aria-pressed={s.id === current.id} onClick={() => setPick(s.id)}
                  className={cx("shrink-0 cursor-pointer rounded-full border px-4 py-1.5 font-mono text-sm", s.id === current.id ? "border-fg bg-fg text-bg" : "border-line bg-surface")}>
                  {s.order!.number}
                </button>
              ))}
            </div>
          )}
          <section className="relative isolate flex min-h-52 flex-col justify-between overflow-hidden rounded-lg bg-fg p-5 text-white shadow-pop lg:min-h-64" aria-live="polite">
            <Photo src={scene(step === 3 ? "feast" : "chef")} eager className="absolute inset-0 -z-20 size-full" />
            <div aria-hidden className="df-scrim absolute inset-0 -z-10" />
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-black/40 px-3 py-1 text-xs font-medium backdrop-blur">{headline}</span>
              {order.eta_minutes && <span className="df-price text-lg">~{order.eta_minutes}{" "}{tr("mins")}</span>}
            </div>
            <p className="mt-3 font-display text-2xl font-bold leading-tight">{detail}</p>
          </section>

          {!cancelled && (
            <section className="df-card p-5">
              <h2 className="mb-3 text-lg">{tr("Kitchen progress")}</h2>
              <ol aria-label={tr("Order progress")}>
                {STEPS.map((s, i) => {
                  const done = i < step || (s.at === "Served" && step === 3);
                  const now = i === step && !done;
                  const at = order.timeline.find((t) => t.status === s.at)?.at;
                  return (
                    <li key={s.at} aria-current={now ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0">
                      {i < STEPS.length - 1 && <span aria-hidden className={cx("absolute left-[1.0625rem] top-9 h-[calc(100%-2.25rem)] w-0.5", i < step ? "bg-secondary" : "bg-line")} />}
                      <span className={cx("grid size-9 shrink-0 place-items-center rounded-full", done ? "bg-secondary text-secondary-fg" : now ? "bg-primary text-primary-fg ring-4 ring-primary/20" : "border border-line text-muted")}>
                        <Icon name={done ? "check" : now ? "flame" : "clock"} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cx("block", done || now ? "font-semibold" : "text-muted")}>{s.title}</span>
                        <span className="block text-xs text-muted">{tr(s.detail)}</span>
                      </span>
                      <span className="font-mono text-xs text-muted">{now && !at ? tr("In progress") : at ? time(at) : tr("Upcoming")}</span>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>

        <div className="grid gap-4">
          <section className="df-card grid gap-3 p-5 print:border-0 print:shadow-none">
            <div className="hidden print:block">
              <p className="text-xl font-bold">{restaurant.name}</p>
              <p className="text-sm">{table} · {order.number} · {new Date(order.placed_at).toLocaleString(localeFor())}</p>
            </div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg">{tr("Your dishes")}</h2>
              <Badge tone={paid ? "success" : order.payment_status === "Failed" ? "danger" : "warning"}>{tr(order.payment_status)}</Badge>
            </div>
            <ul className="grid gap-2 border-b border-line pb-3">
              {order.items.map((i, k) => (
                <li key={k} className="flex items-center gap-3 text-sm">
                  <FoodVisual item={menu.find((m) => m.name === i.name) ?? { id: i.name, category: "", name: i.name, description: "", price: i.unit_price, tags: [], emoji: "🍽️", available: true }} size="sm" className="size-12 shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1">{i.qty}× {i.name}{i.choices.length > 0 && <span className="block text-xs text-muted">{i.choices.map((c) => c.label).join(", ")}</span>}{i.note && <span className="block text-xs text-muted">“{i.note}”</span>}</span>
                  <span className="df-price shrink-0">{formatMoney(i.unit_price * i.qty)}</span>
                </li>
              ))}
            </ul>
            <BillRows totals={totals} format={formatMoney} />
            {!paid && !cancelled && order.payment_status !== "Refunded" && (
              <Button className="print:hidden" onClick={() => void orders.startPayment(current).then(setPaying, (e: Error) => toast(e.message))}>
                <Icon name="card" size={18} />{tr("Pay")}{" "}{formatMoney(order.totals.total)}{" "}{tr("online")}{testPayments && tr(" (test)")}
              </Button>
            )}
            {paid && <Button variant="outline" className="print:hidden" onClick={() => window.print()}><Icon name="printer" size={18} />{tr("Save or print receipt")}</Button>}
            {!paid && !cancelled && <p className="text-xs text-muted print:hidden">{tr("Or pay with cash: tap “Ask for bill”.")}</p>}
          </section>
        </div>
      </main>
      <BottomBar className="print:hidden">
        <Button variant="outline" size="lg" className="min-w-0 flex-1 px-2! text-center text-sm leading-tight" onClick={() => void call("call_server")}><Icon name="bell" size={18} className="hidden sm:block" />{tr("Call server")}</Button>
        <Button variant="outline" size="lg" className="min-w-0 flex-1 px-2! text-center text-sm leading-tight" onClick={() => void call("bill")}><Icon name="bill" size={18} className="hidden sm:block" />{tr("Ask for bill")}</Button>
        <Button size="lg" className="min-w-0 flex-1 px-2! text-center text-sm leading-tight" onClick={onMore}><Icon name="plus" size={18} className="hidden sm:block" />{tr("Order more")}</Button>
      </BottomBar>
      <PaymentDialog payment={paying} onClose={() => setPaying(null)}
        onResult={async (outcome) => {
          if (!paying) return;
          try {
            await orders.confirmPayment(current, paying.id, outcome);
            toast(outcome === "success" ? tr("Payment received") : tr("Payment declined. You can try again."));
          } catch (x) {
            toast((x as Error).message);
          }
          setPaying(null);
        }} />
    </div>
  );
}
