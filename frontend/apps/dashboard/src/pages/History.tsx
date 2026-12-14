import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Card, cx } from "@dineflow/ui";
import type { ApiOrder } from "../api";
import { Empty, PageHeader, Pills, clock, tableNo, today, useDishes, useLoad } from "../kit";
import { OrderDetails } from "./OrderDetails";

/** One day's orders, table by table, including the finished and cancelled ones. */
export function History() {
  const [date, setDate] = useState(today);
  const [orders] = useLoad<ApiOrder[]>(`/dashboard/orders/history?date=${date}`, 15000);
  const [table, setTable] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const dishes = useDishes();
  const tables = [...new Set((orders ?? []).map((o) => o.table))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const picked = tables.includes(table) ? table : "";
  const shown = (orders ?? []).filter((o) => !picked || o.table === picked);
  const kept = shown.filter((o) => o.status !== "Cancelled");

  return (
    <section>
      <PageHeader title={tr("Order history")} subtitle={tr("Every order of the day, by table")}
        action={<input type="date" aria-label={tr("Day")} value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)}
          className="h-10 rounded-full border border-line bg-surface px-4 text-sm" />} />
      {!orders ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <>
          {tables.length > 0 && (
            <div className="mb-4">
              <Pills label={tr("Table")} value={picked} onChange={setTable}
                items={[{ value: "", label: tr("All tables"), count: orders.length }, ...tables.map((t) => ({ value: t, label: `${tr("Table")} ${tableNo(t)}`, count: orders.filter((o) => o.table === t).length }))]} />
            </div>
          )}
          {shown.length === 0 ? <Empty icon="clock">{tr("No orders on this day.")}</Empty> : (
            <Card className="overflow-hidden">
              <p className="flex justify-between gap-3 border-b border-line bg-low px-4 py-2.5 text-sm font-semibold">
                <span>{tr("{0} orders", shown.length)}</span>
                <span className="df-price">{formatMoney(kept.reduce((n, o) => n + o.totals.total, 0))}</span>
              </p>
              <ul className="divide-y divide-line">
                {shown.map((o) => (
                  <li key={o.id}>
                    <button type="button" aria-label={tr("Order {0}", o.number)} onClick={() => setOpenId(o.id)}
                      className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3 text-left text-sm hover:bg-low lg:grid-cols-[6rem_6rem_6rem_minmax(0,1fr)_8rem_7rem] lg:items-center">
                      <span className="font-mono text-muted">{clock(o.placed_at)}</span>
                      <span className="text-right font-mono lg:text-left">{o.number}</span>
                      <span className="font-semibold">{tr("Table")}{" "}{tableNo(o.table)}</span>
                      <span className="col-span-2 truncate lg:col-span-1">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
                      <span className="flex gap-1"><Badge tone={o.status === "Cancelled" ? "danger" : "neutral"}>{tr(o.status)}</Badge><Badge tone={o.payment_status === "Paid" ? "success" : "warning"}>{tr(o.payment_status)}</Badge></span>
                      <span className={cx("df-price text-right", o.status === "Cancelled" && "line-through")}>{formatMoney(o.totals.total)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
      <OrderDetails order={shown.find((o) => o.id === openId) ?? null} dishes={dishes} busy={false} onMove={() => {}} onClose={() => setOpenId(null)} />
    </section>
  );
}
