/** Back office: daily report, alerts and the activity log. */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatMoney } from "@dineflow/mocks";
import { Button, Card, Icon, cx, type IconName } from "@dineflow/ui";
import { api, type ApiOrder, type ServiceRequest } from "../api";
import { Empty, PageHeader, Stat, clock, minutesSince, tableNo, useAction, useLoad } from "../kit";

const today = () => new Date().toLocaleDateString("en-CA");

interface Daily {
  date: string; sales: number; orders: number; average: number; cancelled: number; service_charge: number; duty: number; tax: number; refunded: number;
  paid: { cash: number; card: number; online: number };
  top: { name: string; qty: number; revenue: number }[];
  week: { date: string; sales: number }[];
}

export function Report() {
  const [date, setDate] = useState(today);
  const [r] = useLoad<Daily>(`/dashboard/reports/daily?date=${date}`, 30000);
  const peak = Math.max(1, ...(r?.week.map((d) => d.sales) ?? []));
  const collected = r ? r.paid.cash + r.paid.card + r.paid.online : 0;
  return (
    <section>
      <PageHeader title="Daily report" subtitle="Sales are orders placed that day, without cancelled ones"
        action={<input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Report day" className="h-10 rounded-full border border-line bg-surface px-4 text-sm" />} />
      {r && (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat icon="chart" label="Gross dine-in sales" value={formatMoney(r.sales)} />
            <Stat icon="orders" label="Orders" value={String(r.orders)} hint={`Average ${formatMoney(r.average)}`} />
            <Stat icon="cash" label="Collected" value={formatMoney(collected)} hint={r.refunded ? `${formatMoney(r.refunded)} refunded` : "No refunds"} />
            <Stat icon="bill" label="VAT + duty + service" value={formatMoney(r.tax + r.duty + r.service_charge)} hint={`${r.cancelled} cancelled orders`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
            <Card className="p-5">
              <h2 className="mb-4 text-lg">Last 7 days</h2>
              <ol className="flex h-48 items-end gap-2" aria-label="Sales by day">
                {r.week.map((d) => (
                  <li key={d.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5" title={`${d.date}: ${formatMoney(d.sales)}`}>
                    <span className="df-price hidden truncate text-[0.65rem] text-muted sm:block">{d.sales ? formatMoney(d.sales) : "–"}</span>
                    <span className={cx("w-full max-w-10 rounded-t-sm", d.date === r.date ? "bg-primary" : "bg-primary/35")} style={{ height: `${Math.max(2, (d.sales / peak) * 100)}%` }} />
                    <span className="text-xs text-muted">{new Date(`${d.date}T12:00:00`).toLocaleDateString([], { weekday: "short" })}</span>
                    <span className="sr-only">{formatMoney(d.sales)}</span>
                  </li>
                ))}
              </ol>
            </Card>
            <Card className="grid content-start gap-3 p-5">
              <h2 className="text-lg">How guests paid</h2>
              {(["cash", "card", "online"] as const).map((m) => (
                <div key={m} className="grid gap-1">
                  <div className="flex justify-between text-sm"><span className="capitalize">{m}</span><span className="df-price">{formatMoney(r.paid[m])}</span></div>
                  <span className="h-2 overflow-hidden rounded-full bg-high"><span className="block h-full rounded-full bg-secondary" style={{ width: `${collected ? (r.paid[m] / collected) * 100 : 0}%` }} /></span>
                </div>
              ))}
              <p className="text-xs text-muted">Online is the test gateway for now.</p>
            </Card>
          </div>

          <Card className="overflow-x-auto p-5">
            <h2 className="mb-3 text-lg">Top selling dishes</h2>
            {r.top.length === 0 ? <p className="text-sm text-muted">No sales on this day.</p> : (
              <table className="w-full min-w-72 text-sm">
                <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="py-2 font-medium">Dish</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Revenue</th></tr></thead>
                <tbody>{r.top.map((t) => <tr key={t.name} className="border-b border-line last:border-0"><td className="py-2.5">{t.name}</td><td className="df-price py-2.5 text-right">{t.qty}</td><td className="df-price py-2.5 text-right">{formatMoney(t.revenue)}</td></tr>)}</tbody>
              </table>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}

export function Alerts({ orders, requests, refresh }: { orders: ApiOrder[]; requests: ServiceRequest[]; refresh: () => Promise<unknown> }) {
  const go = useNavigate();
  const { run, busy } = useAction();
  const fresh = orders.filter((o) => o.status === "New");
  const done = async (id: number) => { await run(() => api(`/dashboard/requests/${id}`, { method: "PATCH" }), "Done"); await refresh(); };
  const total = requests.length + fresh.length;

  const Alert = ({ icon, title, detail, action, urgent }: { icon: IconName; title: string; detail: string; action: React.ReactNode; urgent?: boolean }) => (
    <Card className={cx("flex items-center gap-3 p-4", urgent && "border-primary")}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"><Icon name={icon} /></span>
      <div className="min-w-0 flex-1"><p className="font-medium">{title}</p><p className="text-xs text-muted">{detail}</p></div>
      {action}
    </Card>
  );

  return (
    <section className="max-w-3xl">
      <PageHeader title="Notifications" subtitle={`${total} open ${total === 1 ? "alert" : "alerts"}`} />
      {total === 0 && <Empty icon="bell">All quiet.</Empty>}
      <div className="grid gap-2">
        {requests.map((r) => (
          <Alert key={r.id} urgent icon={r.type === "bill" ? "bill" : "bell"} title={`Table ${tableNo(r.table)} ${r.type === "bill" ? "asked for the bill" : "called a server"}`} detail={`${minutesSince(r.at)} min ago`}
            action={<Button size="sm" disabled={busy} onClick={() => void done(r.id)}>Acknowledge</Button>} />
        ))}
        {fresh.map((o) => (
          <Alert key={o.id} icon="orders" title={`New order ${o.number} · Table ${tableNo(o.table)}`} detail={`${clock(o.placed_at)} · ${formatMoney(o.totals.total)}`}
            action={<Button size="sm" variant="soft" onClick={() => go("/orders")}>View</Button>} />
        ))}
      </div>
    </section>
  );
}

interface Event { kind: "order" | "payment" | "refund" | "cancel"; who: string; what: string; where: string; amount: number | null; at: string }

export function Activity() {
  const [events] = useLoad<Event[]>("/dashboard/activity", 15000);
  return (
    <section className="max-w-3xl">
      <PageHeader title="Activity log" subtitle="Orders, payments, cancellations and refunds, newest first" />
      {events && events.length === 0 && <Empty icon="log">Nothing has happened yet.</Empty>}
      {events && events.length > 0 && (
        <Card className="p-2">
          <ol className="divide-y divide-line">
            {events.map((e, i) => (
              <li key={i} className="flex items-center gap-3 p-3">
                <span className={cx("size-2.5 shrink-0 rounded-full", e.kind === "payment" ? "bg-success" : e.kind === "order" ? "bg-primary" : "bg-danger")} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm"><b>{e.who}</b> {e.what}{e.amount !== null && <span className="df-price"> · {formatMoney(e.amount)}</span>}</p>
                  {e.where && <p className="truncate text-xs text-muted">{e.where}</p>}
                </div>
                <time className="shrink-0 font-mono text-xs text-muted" dateTime={e.at}>{new Date(e.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </section>
  );
}
