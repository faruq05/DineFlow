import { localeFor, tr } from "@dineflow/i18n";
import { useCallback, useEffect, useState } from "react";
import { formatMoney, restaurant, type OrderStatus } from "@dineflow/mocks";
import { Badge, Button, Icon, Photo, cx, scene, useToast } from "@dineflow/ui";
import { api } from "../api";
import { useMenu } from "../data";
import { reviewable, type DinerOrder, type Orders, type TableBill } from "../orders";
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
/** What the guest sees for one dish: how far the kitchen has got with it. */
function dishLine(i: DinerOrder["items"][number]): string {
  if (i.status === "Served") return tr("Served");
  if (i.status === "Ready") return tr("Ready to serve");
  if (i.status === "Preparing") return tr("{0} of {1} ready", i.progress.ready, i.progress.qty);
  return tr("Waiting in the kitchen queue");
}

const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString(localeFor(), { hour: "numeric", minute: "2-digit" }) : "");

/** Screen 6: live order tracking. Dine-in only. */
export function Tracking({ orders, onBack, onMore, onCash, onReview }: {
  orders: Orders; onBack: () => void; onMore: () => void; onCash: (id: string) => void; onReview: (id: string) => void;
}) {
  const { token, testPayments, onlinePayments, menu } = useMenu();
  const table = useTableLabel();
  const toast = useToast();
  const [pick, setPick] = useState<string | null>(null);
  const [paying, setPaying] = useState<{ id: string; amount: number } | null>(null);
  const list = orders.saved.filter((s) => s.order);
  const current = list.find((s) => s.id === pick) ?? list[list.length - 1];
  const order = current?.order;

  // The bill covers the whole sitting of the newest order shown, tablemates' orders included.
  const [bill, setBill] = useState<TableBill | null>(null);
  const { loadBill } = orders;
  const billId = current?.id;
  const billTrack = current?.track;
  const refreshBill = useCallback(() => {
    if (billId && billTrack) void loadBill({ id: billId, track: billTrack }).then(setBill, () => {}); // retried on the next tick
  }, [loadBill, billId, billTrack]);
  useEffect(() => {
    refreshBill();
    const timer = setInterval(refreshBill, 5000);
    return () => clearInterval(timer);
  }, [refreshBill]);

  const [asking, setAsking] = useState(false);
  const [receiptTo, setReceiptTo] = useState("");
  const [receiptSent, setReceiptSent] = useState<string | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const sendReceipt = async () => {
    if (!current?.track || !current.id) return;
    setReceiptBusy(true);
    try {
      await orders.emailReceipt({ id: current.id, track: current.track }, receiptTo.trim());
      setReceiptSent(receiptTo.trim());
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setReceiptBusy(false);
    }
  };
  const call = (type: "call_server" | "bill") => api(`/t/${token}/requests`, { method: "POST", body: { type } })
    .then(() => { toast(type === "bill" ? tr("The bill is on its way") : tr("A server is coming over")); return true; }, (e: Error) => { toast(e.message); return false; });
  // The confirmation screen only opens once staff have actually been asked.
  const payCash = async () => {
    if (!current) return;
    setAsking(true);
    const sent = await call("bill");
    setAsking(false);
    if (sent) onCash(current.id);
  };
  const toRate = reviewable(orders.saved)[0];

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
  const settled = !!bill && bill.due === 0 && bill.totals.total > 0;
  const paid = order.payment_status === "Paid";
  const cancelled = order.status === "Cancelled";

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
          <section className="df-card grid gap-3 p-5 print:hidden">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg">{tr("Your dishes")}</h2>
              <Badge tone={paid ? "success" : order.payment_status === "Failed" ? "danger" : "warning"}>{tr(order.payment_status)}</Badge>
            </div>
            <ul className="grid gap-2 border-b border-line pb-3">
              {order.items.map((i, k) => (
                <li key={k} className="flex items-center gap-3 text-sm">
                  <FoodVisual item={menu.find((m) => m.name === i.name) ?? { id: i.name, category: "", name: i.name, description: "", price: i.unit_price, tags: [], emoji: "🍽️", available: true }} size="sm" className="size-12 shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1">{i.qty}× {i.name}{i.choices.length > 0 && <span className="block text-xs text-muted">{i.choices.map((c) => c.label).join(", ")}</span>}{i.note && <span className="block text-xs text-muted">“{i.note}”</span>}<span className={cx("block text-xs font-medium", i.status === "Ready" || i.status === "Served" ? "text-secondary" : "text-muted")}>{dishLine(i)}</span></span>
                  <span className="df-price shrink-0">{formatMoney(i.unit_price * i.qty)}</span>
                </li>
              ))}
            </ul>
            <BillRows totals={order.totals} format={formatMoney} />
          </section>

          {bill && (
            <section className="df-card grid gap-3 p-5 print:border-0 print:shadow-none">
              <div className="hidden print:block">
                <p className="text-xl font-bold">{restaurant.name}</p>
                <p className="text-sm">{table} · {new Date(order.placed_at).toLocaleString(localeFor())}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg">{tr("Order history and bill")}</h2>
                {settled && <Badge tone="success">{tr("Paid")}</Badge>}
              </div>
              <ul className="grid gap-3 border-b border-line pb-3">
                {bill.orders.map((o) => (
                  <li key={o.id} className="text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold">{o.number}</span>
                      <span className="text-xs text-muted">{time(o.placed_at)} · {tr(HEADLINE[o.status][0])} · {tr(o.payment_status)}</span>
                      <span className={cx("df-price", o.status === "Cancelled" && "line-through")}>{formatMoney(o.totals.total)}</span>
                    </div>
                    <p className="text-xs text-muted">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                  </li>
                ))}
              </ul>
              <BillRows totals={bill.totals} format={formatMoney} />
              {bill.due > 0 && bill.due !== bill.totals.total && <p className="flex justify-between text-sm font-semibold"><span>{tr("Still to pay")}</span><span className="df-price">{formatMoney(bill.due)}</span></p>}
              {bill.can_pay && (
                <div className="grid gap-2 print:hidden sm:grid-cols-2">
                  <Button variant="outline" loading={asking} onClick={() => void payCash()}><Icon name="cash" size={18} />{tr("Pay with cash")}</Button>
                  {onlinePayments && (
                    <Button onClick={() => void orders.startPayment(current).then(setPaying, (e: Error) => toast(e.message))}>
                      <Icon name="card" size={18} />{tr("Pay {0} online", formatMoney(bill.due))}{testPayments && tr(" (test)")}
                    </Button>
                  )}
                </div>
              )}
              {!bill.can_pay && bill.due > 0 && <p className="text-xs text-muted print:hidden">{tr("You can pay once everything is served. Order more any time before that.")}</p>}
              {toRate && <Button variant="secondary" className="print:hidden" onClick={() => onReview(toRate.id)}>{tr("Rate your meal")}</Button>}
              {(settled || paid) && <Button variant="outline" className="print:hidden" onClick={() => window.print()}><Icon name="printer" size={18} />{tr("Save or print receipt")}</Button>}
              {(settled || paid) && (receiptSent ? (
                <p className="text-sm text-muted print:hidden">{tr("Receipt sent to {0}.", receiptSent)}</p>
              ) : (
                <form className="flex gap-2 print:hidden" onSubmit={(e) => { e.preventDefault(); void sendReceipt(); }}>
                  <input type="email" required value={receiptTo} onChange={(e) => setReceiptTo(e.target.value)} placeholder={tr("Your email for the receipt")} aria-label={tr("Email the receipt to")}
                    className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm shadow-card placeholder:text-muted focus:border-primary" />
                  <Button type="submit" variant="outline" loading={receiptBusy}>{tr("Email receipt")}</Button>
                </form>
              ))}
            </section>
          )}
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
            refreshBill();
            toast(outcome === "success" ? tr("Payment received") : tr("Payment declined. You can try again."));
            if (outcome === "success" && toRate) onReview(toRate.id);
          } catch (x) {
            toast((x as Error).message);
          }
          setPaying(null);
        }} />
    </div>
  );
}
