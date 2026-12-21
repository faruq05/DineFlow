import { tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { formatMoney, restaurant } from "@dineflow/mocks";
import { Badge, Button, Icon, Photo, cx, scene, useToast } from "@dineflow/ui";
import { reviewable, type DinerOrder, type Orders, type TableBill } from "../orders";
import { BillRows, TopBar, useTableLabel } from "../parts";

/** The table has asked to pay with cash: the final bill, and what happens next. */
export function CashConfirm({ orders, id, onBack, onReview }: { orders: Orders; id?: string; onBack: () => void; onReview: (id: string) => void }) {
  const table = useTableLabel();
  const [bill, setBill] = useState<TableBill | null>(null);
  const [failed, setFailed] = useState("");
  const current = orders.saved.find((s) => s.id === id);
  const track = current?.track;
  const { loadBill } = orders;
  useEffect(() => {
    if (!id || !track) return;
    const load = () => void loadBill({ id, track }).then((b) => { setBill(b); setFailed(""); }, (e: Error) => setFailed(e.message));
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [loadBill, id, track]);

  const paid = !!bill && bill.due === 0 && bill.totals.total > 0;
  const next = reviewable(orders.saved)[0];

  return (
    <div className="pb-10">
      <TopBar title={tr("Your bill")} subtitle={table} onBack={onBack} />
      <main className="mx-auto grid max-w-xl gap-4 px-4 py-4">
        <section className="df-card df-pop grid justify-items-center gap-2 p-6 text-center" role="status">
          <span className="grid size-16 place-items-center rounded-full bg-success/15 text-success"><Icon name="check" size={30} /></span>
          <h2 className="text-2xl">{paid ? tr("Payment received") : tr("Your order has been received!")}</h2>
          <p className="text-muted">{paid ? tr("Your table is settled. Thank you.") : tr("A server is on the way to collect your payment. Please have your cash ready.")}</p>
        </section>

        {!current ? <p className="text-center text-sm text-muted">{tr("No order from this phone yet.")}</p> : !bill ? (
          <p className="df-card p-5 text-center text-sm text-muted" role={failed ? "alert" : "status"}>{failed || tr("Loading your bill…")}</p>
        ) : (
          <section className="df-card grid gap-3 p-5">
            <h2 className="text-lg">{tr("Final bill")}</h2>
            <ul className="grid gap-1.5 border-b border-line pb-3 text-sm">
              {bill.orders.filter((o) => o.status !== "Cancelled").flatMap((o) => o.items.map((i, k) => (
                <li key={`${o.id}-${k}`} className="flex justify-between gap-3">
                  <span className="min-w-0">{i.qty}× {i.name}{i.choices.length > 0 && <span className="text-muted"> ({i.choices.map((c) => c.label).join(", ")})</span>}</span>
                  <span className="df-price shrink-0">{formatMoney(i.qty * i.unit_price)}</span>
                </li>
              )))}
            </ul>
            <BillRows totals={bill.totals} format={formatMoney} />
            <p className="flex justify-between rounded-md bg-low p-3 font-semibold">
              <span>{paid ? tr("Paid") : tr("Amount to pay")}</span><span className="df-price">{formatMoney(paid ? bill.totals.total : bill.due)}</span>
            </p>
          </section>
        )}

        <div className="grid gap-2">
          {next && <Button size="lg" block onClick={() => onReview(next.id)}>{tr("Rate your meal")}</Button>}
          <Button size="lg" variant="outline" block onClick={onBack}>{tr("Back to my order")}</Button>
        </div>
      </main>
    </div>
  );
}

/** One rating per served order; skipping is always allowed. */
export function Review({ orders, id, onDone }: { orders: Orders; id?: string; onDone: () => void }) {
  const table = useTableLabel();
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = orders.saved.find((s) => s.id === id);
  const open = !!current && reviewable(orders.saved).some((s) => s.id === current.id);

  async function send() {
    if (!current) return;
    if (!rating) return setError(tr("Tap a star to rate your meal."));
    setBusy(true); // no double submit; the server also refuses a second review
    setError("");
    try {
      await orders.submitReview(current, rating, comment.trim());
      toast(tr("Thank you for your review"));
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="pb-10">
      <TopBar title={tr("Rate your meal")} subtitle={table} onBack={onDone} />
      <main className="mx-auto grid max-w-xl gap-4 px-4 py-4">
        <section className="df-card grid gap-4 p-5">
          {!open ? <p className="text-center text-muted">{current?.order?.review ? tr("You have already reviewed this order.") : tr("You can leave a review once your food is served.")}</p> : (
            <>
              <h2 className="text-center text-lg">{tr("How was order {0}?", current.order!.number)}</h2>
              <div className="flex justify-center gap-1" role="radiogroup" aria-label={tr("Rating")}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={tr("{0} of 5 stars", n)} onClick={() => { setRating(n); setError(""); }}
                    className={cx("size-12 cursor-pointer rounded-full text-3xl transition hover:scale-110", n <= rating ? "text-warning" : "text-muted/50")}>★</button>
                ))}
              </div>
              <label className="grid gap-1.5 text-sm font-medium">{tr("Tell us about it (optional)")}
                <textarea rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} className="rounded-md border border-line bg-surface p-3 font-normal" />
              </label>
              {error && <p role="alert" className="text-sm text-danger">{error}</p>}
              <Button size="lg" block loading={busy} onClick={() => void send()}>{tr("Submit review")}</Button>
            </>
          )}
          <Button variant="outline" size="lg" block onClick={onDone}>{open ? tr("Skip") : tr("Continue")}</Button>
        </section>
      </main>
    </div>
  );
}

export function ThankYou({ onMenu, onBack }: { onMenu: () => void; onBack: () => void }) {
  const table = useTableLabel();
  return (
    <div className="pb-10">
      <TopBar title={tr("Thank you")} subtitle={table} onBack={onBack} />
      <main className="mx-auto max-w-xl px-4 py-4">
        <section className="df-card df-pop grid justify-items-center gap-4 overflow-hidden pb-8 text-center">
          <Photo src={scene("feast")} className="h-52 w-full" />
          <h2 className="px-5 text-2xl">{tr("Thank you for dining with us!")}</h2>
          <p className="px-5 text-muted">{tr("We appreciate your visit and hope to serve you again soon.")}</p>
          <div className="flex flex-wrap justify-center gap-2 px-5">
            <Button onClick={onBack}>{tr("Back to my order")}</Button>
            <Button variant="outline" onClick={onMenu}>{tr("Browse the menu")}</Button>
          </div>
        </section>
      </main>
    </div>
  );
}

/** Shown on the menu once the whole bill is paid. Every figure and name comes from the restaurant's own data. */
export function SettledThanks({ orders, onMenu, onTrack }: { orders: DinerOrder[]; onMenu: () => void; onTrack: () => void }) {
  const table = useTableLabel();
  const [open, setOpen] = useState(false);
  const subtotal = orders.reduce((sum, o) => sum + o.totals.subtotal, 0);
  const total = orders.reduce((sum, o) => sum + o.totals.total, 0);
  const discount = orders.reduce((sum, o) => sum + (o.totals.discount ?? 0), 0);
  const charges = total - subtotal + discount;
  const numbers = orders.map((o) => o.number).join(", ");
  const date = new Date().toLocaleDateString(restaurant.locale, { day: "numeric", month: "short", year: "numeric" });
  return (
    <div className="pb-10">
      <TopBar title={tr("Thank you")} subtitle={table} onBack={onTrack} />
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-6">
        <header className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white"><Icon name="cart" size={18} /></span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{restaurant.name}</p>
              <p className="truncate text-sm text-muted">{table}</p>
            </div>
          </div>
          <span className="shrink-0"><Badge tone="success">{tr("Paid")} {formatMoney(total)}</Badge></span>
        </header>

        <section className="df-card relative grid justify-items-center gap-4 overflow-hidden px-5 pb-8 pt-8 text-center">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} aria-hidden className="df-sparkle absolute size-2 rounded-full bg-primary" style={{ left: `${12 + i * 14}%`, top: `${8 + (i % 3) * 12}%`, animationDelay: `${i * 0.18}s` }} />
          ))}
          <div className="df-pop grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
            <svg viewBox="0 0 36 36" className="size-9" fill="none" aria-hidden>
              <path d="M9 18.5L15 24.5L27 12.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1} className="df-draw" />
            </svg>
          </div>
          <h2 className="df-rise text-2xl">{tr("Thank you for sharing a meal with us!")}</h2>
          <p className="df-rise text-muted">{tr("We're truly happy you chose to spend part of your day with us.")}</p>
          <Photo src={scene("feast")} className="df-rise h-48 w-full rounded-xl" />
        </section>

        <section className="df-card grid gap-3 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-primary">
            <Icon name="heart" size={18} />{tr("From our table to yours")}
          </div>
          <p className="text-base">{tr("We hope you enjoyed every bite, every conversation and every little moment at our table. Thank you for choosing us today and we look forward to welcoming you back soon.")}</p>
          <div className="flex items-center justify-between border-t border-line pt-3 text-sm text-muted">
            <span>{tr("The {0} team", restaurant.name)}</span>
            <span className="tabular-nums">{date}</span>
          </div>
        </section>

        <section className="df-card overflow-hidden">
          <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left">
            <span className="flex items-center gap-2 text-sm font-semibold"><Icon name="bill" size={18} />{tr("View bill summary")}</span>
            <span className="flex items-center gap-2 text-sm text-muted tabular-nums">
              {formatMoney(total)}
              <Icon name="chevron" size={16} className={cx("transition-transform", open && "rotate-90")} />
            </span>
          </button>
          {open && (
            <div className="grid gap-2 border-t border-line px-5 pb-5 pt-3 text-sm">
              {numbers && <p className="text-muted">#{numbers}</p>}
              <div className="flex justify-between text-muted"><span>{tr("Items subtotal")}</span><span className="tabular-nums">{formatMoney(subtotal)}</span></div>
              {charges !== 0 && <div className="flex justify-between text-muted"><span>{tr("Tax and service")}</span><span className="tabular-nums">{formatMoney(charges)}</span></div>}
              <div className="flex justify-between border-t border-line pt-2 font-semibold"><span>{tr("Total paid")}</span><span className="tabular-nums">{formatMoney(total)}</span></div>
            </div>
          )}
        </section>

        <footer className="df-rise grid gap-3 text-center">
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={onMenu}>{tr("Browse the menu")}</Button>
            <Button variant="outline" onClick={onTrack}>{tr("Back to my order")}</Button>
          </div>
          <p className="text-sm text-muted">{tr("Thank you for dining with {0}", restaurant.name)}</p>
          <p className="text-lg font-semibold text-primary">{tr("Visit us again soon!")}</p>
        </footer>
      </main>
    </div>
  );
}
