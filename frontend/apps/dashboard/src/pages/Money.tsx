import { localeFor, tr } from "@dineflow/i18n";
/** Cashier (settle a table) and cancellations/refunds. */
import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { formatMoney, restaurant } from "@dineflow/mocks";
import { Badge, Button, Card, Icon, Select, cx } from "@dineflow/ui";
import { api, newKey, type ApiOrder, type Bill } from "../api";
import { DishThumb, Empty, PageHeader, Stat, Stats, clock, tableNo, useAction, useDishes, useLoad } from "../kit";

const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
  <div className={cx("flex justify-between gap-3", strong ? "border-t border-line pt-3 text-lg font-semibold" : "text-sm text-muted")}>
    <dt>{tr(k)}</dt><dd className={cx("df-price", strong && "text-2xl text-primary")}>{v}</dd>
  </div>
);

export function Cashier() {
  const [params, setParams] = useSearchParams();
  const [bills, reload] = useLoad<Bill[]>("/dashboard/bills", 5000);
  const { run, busy } = useAction();
  const attempt = useRef<{ sig: string; key: string }>(undefined);
  const picked = bills?.find((b) => b.id === params.get("session")) ?? bills?.[0];
  const dishes = useDishes();
  // The server refuses to settle while anything is still being made or waiting to be carried out.
  const unserved = picked?.orders.filter((o) => !["Served", "Completed"].includes(o.status)).length ?? 0;

  async function settle(method: "cash" | "card" | null) {
    if (!picked) return;
    const what = method ? tr("Record {0} received by {1} and close table {2}?", formatMoney(picked.totals.due), tr(method), tableNo(picked.table)) : tr("Close table {0}?", tableNo(picked.table));
    if (!window.confirm(what)) return;
    const sig = `${picked.id}:${method}:${picked.totals.due}`;
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: newKey() };
    await run(() => api(`/dashboard/bills/${picked.id}/settle`, { method: "POST", body: { method }, headers: { "Idempotency-Key": attempt.current!.key } }),
      method ? "Payment recorded and table closed" : "Table closed");
    await reload();
  }

  return (
    <section>
      <div className="print:hidden"><PageHeader title={tr("Cashier")} subtitle={tr("Open tables waiting to be settled")} /></div>
      {bills && (
        <div className="print:hidden">
          <Stats>
            <Stat icon="table" label={tr("Open tables")} value={String(bills.length)} />
            <Stat icon="bill" tone="accent" label={tr("Still to collect")} value={formatMoney(bills.reduce((n, b) => n + b.totals.due, 0))} />
            <Stat icon="check" tone="success" label={tr("Paid, ready to close")} value={String(bills.filter((b) => b.totals.due === 0).length)} />
            <Stat icon="orders" tone="secondary" label={tr("Orders on open tables")} value={String(bills.reduce((n, b) => n + b.orders.length, 0))} />
          </Stats>
        </div>
      )}
      {bills && bills.length === 0 && <Empty icon="cash">{tr("No open tables. Everything is settled.")}</Empty>}
      {bills && bills.length > 0 && picked && (
        <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start 2xl:grid-cols-[34rem_minmax(0,1fr)]">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2 print:hidden" aria-label={tr("Open checks")}>
            {bills.map((b) => (
              <li key={b.id}>
                <button type="button" aria-pressed={picked.id === b.id} onClick={() => setParams({ session: b.id }, { replace: true })}
                  className={cx("df-card flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left", picked.id === b.id && "border-primary bg-primary/10")}>
                  <span className="min-w-0">
                    <span className="block font-display text-lg font-bold">{tr("Table")}{" "}{tableNo(b.table)}</span>
                    <span className="block truncate font-mono text-xs text-muted">{b.orders.map((o) => o.number).join(", ")}</span>
                  </span>
                  <span className="grid justify-items-end gap-1">
                    <span className="df-price text-lg">{formatMoney(b.totals.total)}</span>
                    {b.totals.due === 0 && <Badge tone="success">{tr("Paid")}</Badge>}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <Card className="grid content-start gap-4 p-5 md:max-lg:order-first">
            <div className="hidden text-center print:block">
              <p className="text-xl font-bold">{restaurant.name}</p>
              <p className="text-sm">{new Date().toLocaleString(localeFor())}</p>
            </div>
            <div>
              <p className="text-xs text-muted">{tr("Selected check · opened")}{" "}{clock(picked.opened_at)}</p>
              <h2 className="text-2xl">{tr("Table")}{" "}{tableNo(picked.table)}</h2>
            </div>
            <ul className="grid gap-1.5 border-y border-line py-3">
              {picked.orders.flatMap((o) => o.items.map((i, k) => (
                <li key={`${o.id}-${k}`} className="flex items-center gap-3 py-1 text-sm">
                  <DishThumb dish={dishes.get(i.name)} className="size-10 print:hidden" />
                  <span className="min-w-0 flex-1">{i.qty}× {i.name}{i.choices.length > 0 && <span className="text-muted"> ({i.choices.map((c) => c.label).join(", ")})</span>}</span>
                  <span className="df-price">{formatMoney(i.qty * i.unit_price)}</span>
                </li>
              )))}
            </ul>
            <dl className="grid gap-1.5 rounded-md bg-low p-4 sm:w-full sm:max-w-md sm:justify-self-end">
              <Row k="Subtotal" v={formatMoney(picked.totals.subtotal)} />
              {!!picked.totals.discount && <Row k="Coupon discount" v={`−${formatMoney(picked.totals.discount)}`} />}
              {picked.totals.charges.map((c) => <Row key={`${c.name}-${c.rate_bps}`} k={`${tr(c.name)} (${c.rate_bps / 100}%)`} v={formatMoney(c.amount)} />)}
              <Row k="Total" v={formatMoney(picked.totals.total)} strong />
              {picked.totals.due !== picked.totals.total && <Row k="Already paid" v={formatMoney(picked.totals.total - picked.totals.due)} />}
              {picked.totals.due !== picked.totals.total && <Row k="Due now" v={formatMoney(picked.totals.due)} />}
            </dl>
            <div className="grid gap-2 sm:grid-cols-2 print:hidden">
              {unserved > 0 && <p role="status" className="rounded-md bg-warning/15 p-3 text-sm text-warning sm:col-span-2">{tr("{0} order(s) not served yet. Serve or cancel them before settling.", unserved)}</p>}
              {picked.totals.due > 0 ? (
                <>
                  <Button size="lg" variant="secondary" loading={busy} disabled={unserved > 0} onClick={() => void settle("cash")}><Icon name="cash" size={18} />{tr("Settle cash ·")}{" "}{formatMoney(picked.totals.due)}</Button>
                  <Button size="lg" loading={busy} disabled={unserved > 0} onClick={() => void settle("card")}><Icon name="card" size={18} />{tr("Settle card ·")}{" "}{formatMoney(picked.totals.due)}</Button>
                </>
              ) : (
                <Button size="lg" className="sm:col-span-2" loading={busy} disabled={unserved > 0} onClick={() => void settle(null)}><Icon name="check" size={18} />{tr("Close table")}</Button>
              )}
              <Button variant="outline" className="sm:col-span-2" onClick={() => window.print()}><Icon name="printer" size={18} />{tr("Print bill")}</Button>
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}

interface PaidRow { id: string; method: string; status: string; amount: number; paid_at: string; table: string | null; orders: string[]; refund_reason: string | null }
const REASONS = ["Guest changed their mind", "Item not available", "Wrong order", "Quality complaint", "Duplicate order"];

export function Cancellations({ orders, refresh, owner }: { orders: ApiOrder[]; refresh: () => Promise<unknown>; owner: boolean }) {
  const open = orders.filter((o) => ["New", "Accepted", "Preparing"].includes(o.status));
  const [id, setId] = useState("");
  const [reason, setReason] = useState(REASONS[0]!);
  const { run, busy } = useAction();
  const chosen = open.find((o) => o.id === id) ?? open[0];

  async function cancel() {
    if (!chosen || !window.confirm(tr("Cancel order {0} for table {1}?", chosen.number, tableNo(chosen.table)))) return;
    await run(() => api(`/dashboard/orders/${chosen.id}/status`, { method: "PATCH", body: { status: "Cancelled", reason } }), "Order cancelled");
    await refresh();
  }

  return (
    <section>
      <PageHeader title={tr("Cancellations and refunds")} subtitle={tr("Every change is recorded in the activity log")} />
      <Stats>
        <Stat icon="undo" label={tr("Can be cancelled")} value={String(open.length)} hint={tr("Not yet ready or served")} />
        <Stat icon="check" tone="success" label={tr("Ready or served")} value={String(orders.filter((o) => ["Ready", "Served"].includes(o.status)).length)} hint={tr("These stay on the bill")} />
        <Stat icon="close" tone="danger" label={tr("Cancelled")} value={String(orders.filter((o) => o.status === "Cancelled").length)} hint={tr("In the current list")} />
        <Stat icon="bill" tone="accent" label={tr("Value still cancellable")} value={formatMoney(open.reduce((n, o) => n + o.totals.total, 0))} />
      </Stats>
      <div className="grid gap-4 lg:grid-cols-[24rem_minmax(0,1fr)] lg:items-start">
        <Card className="grid gap-4 p-5 lg:sticky lg:top-20">
          <h2 className="text-lg">{tr("Cancel an order")}</h2>
          {!chosen ? <p className="text-sm text-muted">{tr("No order can be cancelled right now. Orders that are ready or served stay on the bill.")}</p> : (
            <>
              <Select label={tr("Order")} value={chosen.id} onChange={setId} options={open.map((o) => ({ value: o.id, label: tr("{0} · Table {1} · {2} · {3}", o.number, tableNo(o.table), o.status, formatMoney(o.totals.total)) }))} />
              <Select label={tr("Reason")} value={reason} onChange={setReason} options={REASONS.map((r) => ({ value: r, label: tr(r) }))} />
              {chosen.payment_status === "Paid" && <p role="status" className="text-sm text-warning">{tr("This order is paid. Refund it first, then cancel.")}</p>}
              <Button variant="danger" size="lg" loading={busy} disabled={chosen.payment_status === "Paid"} onClick={() => void cancel()}>{tr("Cancel order")}</Button>
            </>
          )}
        </Card>
        {owner ? <Refunds reason={reason} /> : <Card className="p-5 text-sm text-muted">{tr("Only the owner can give refunds.")}</Card>}
      </div>
    </section>
  );
}

function Refunds({ reason }: { reason: string }) {
  const [rows, reload] = useLoad<PaidRow[]>("/dashboard/payments", 10000);
  const { run, busy } = useAction();
  async function refund(p: PaidRow) {
    const why = window.prompt(tr("Refund {0} ({1})?\nGive cash back yourself; card refunds go through your terminal.\nReason:", formatMoney(p.amount), tr(p.method)), reason);
    if (!why?.trim()) return;
    await run(() => api(`/dashboard/payments/${p.id}/refund`, { method: "POST", body: { reason: why.trim().slice(0, 200) } }), "Marked as refunded");
    await reload();
  }
  return (
    <Card className="grid content-start gap-3 p-5">
      <h2 className="text-lg">{tr("Recent payments")}</h2>
      {rows?.length === 0 && <p className="text-sm text-muted">{tr("No payments yet.")}</p>}
      <ul className="grid max-h-[70dvh] content-start gap-2 overflow-y-auto 2xl:grid-cols-2">
        {rows?.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-md border border-line p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{p.orders.join(", ") || tr("Payment")}{p.table && tr(" · Table {0}", tableNo(p.table))}</p>
              <p className="truncate text-xs text-muted">{tr(p.method)} · {clock(p.paid_at)}{p.refund_reason && ` · ${p.refund_reason}`}</p>
            </div>
            <span className={cx("df-price", p.status === "Refunded" && "text-danger line-through")}>{formatMoney(p.amount)}</span>
            {p.status === "Paid" ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void refund(p)}>{tr("Refund")}</Button> : <Badge tone="danger">{tr("Refunded")}</Badge>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
