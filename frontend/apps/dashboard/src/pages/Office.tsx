import { localeFor, tr } from "@dineflow/i18n";
/** Back office: daily report, alerts and the activity log. */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Button, Card, Icon, cx, type IconName } from "@dineflow/ui";
import { api, type ApiOrder, type ServiceRequest } from "../api";
import { DayBars, DishThumb, Empty, PageHeader, Panel, Pills, ShareBars, Stat, Stats, ToneBars, clock, minutesSince, tableNo, today, useAction, useDishes, useLoad, type Daily } from "../kit";

export function Report() {
  const [date, setDate] = useState(today);
  const [r] = useLoad<Daily>(`/dashboard/reports/daily?date=${date}`, 30000);
  const dishes = useDishes();
  const best = Math.max(1, ...(r?.top.map((t) => t.revenue) ?? []));
  const collected = r ? r.paid.cash + r.paid.card + r.paid.online : 0;
  return (
    <section>
      <PageHeader title={tr("Daily report")} subtitle={tr("Sales are orders placed that day, without cancelled ones")}
        action={<input type="date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={tr("Report day")} className="h-10 rounded-full border border-line bg-surface px-4 text-sm" />} />
      {r && (
        <>
          <Stats>
            <Stat icon="chart" label={tr("Gross dine-in sales")} value={formatMoney(r.sales)} />
            <Stat icon="orders" tone="accent" label={tr("Orders")} value={String(r.orders)} hint={tr("Average {0}", formatMoney(r.average))} />
            <Stat icon="cash" tone="success" label={tr("Collected")} value={formatMoney(collected)} hint={r.refunded ? tr("{0} refunded", formatMoney(r.refunded)) : tr("No refunds")} />
            <Stat icon="bill" tone="secondary" label={tr("Taxes and charges")} value={formatMoney(r.charges.reduce((n, c) => n + c.amount, 0))} hint={tr("{0} cancelled orders", r.cancelled)} />
          </Stats>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel title={tr("Last 7 days")} action={<span className="text-xs text-muted">{tr("Week total")}{" "}<b className="df-price text-fg">{formatMoney(r.week.reduce((n, d) => n + d.sales, 0))}</b></span>}>
              <DayBars days={r.week} selected={r.date} className="h-72" allLabels />
            </Panel>
            <Panel title={tr("How guests paid")}>
              <ToneBars rows={(["cash", "card", "online"] as const).map((m) => ({ label: tr(m), value: r.paid[m], shown: formatMoney(r.paid[m]), tone: m === "cash" ? "success" : m === "card" ? "primary" : "accent" }))} />
              <p className="mt-4 text-xs text-muted">{tr("Online is the test gateway for now.")}</p>
              <dl className="mt-4 grid gap-2 border-t border-line pt-4 text-sm">
                {[...r.charges.map((c) => [`${tr(c.name)} (${c.rate_bps / 100}%)`, c.amount] as const), [tr("Refunded"), r.refunded] as const].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="df-price">{formatMoney(v)}</dd></div>
                ))}
              </dl>
            </Panel>
          </div>

          <Panel title={tr("Top selling dishes")} className="mt-4" flush>
            {r.top.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No sales on this day.")}</p> : (
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line bg-low text-left text-xs text-muted"><th className="px-4 py-2 font-medium">{tr("Dish")}</th><th className="hidden w-1/3 px-4 py-2 font-medium md:table-cell">{tr("Share of the best seller")}</th><th className="px-4 py-2 text-right font-medium">{tr("Qty")}</th><th className="px-4 py-2 text-right font-medium">{tr("Revenue")}</th></tr></thead>
                <tbody>
                  {r.top.map((t) => (
                    <tr key={t.name} className="border-b border-line last:border-0">
                      <td className="px-4 py-2"><span className="flex items-center gap-3"><DishThumb dish={dishes.get(t.name)} className="size-11" />{t.name}</span></td>
                      <td className="hidden px-4 py-2 md:table-cell"><span className="block h-2 rounded-full bg-high"><span className="block h-full rounded-r-[4px] bg-primary" style={{ width: `${(t.revenue / best) * 100}%` }} /></span></td>
                      <td className="df-price px-4 py-2 text-right">{t.qty}</td>
                      <td className="df-price px-4 py-2 text-right">{formatMoney(t.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
          <Panel title={tr("Guest reviews")} className="mt-4">
            {r.reviews.length === 0 ? <p className="text-sm text-muted">{tr("No reviews on this day.")}</p> : (
              <ul className="grid gap-3 text-sm">
                {r.reviews.map((v) => (
                  <li key={v.order}><span aria-label={tr("{0} of 5 stars", v.rating)} className="text-warning">{"★".repeat(v.rating)}{"☆".repeat(5 - v.rating)}</span><span className="ml-2 text-muted">{v.order} · {tr("Table")}{" "}{tableNo(v.table)}</span>{v.comment && <p>{v.comment}</p>}</li>
                ))}
              </ul>
            )}
          </Panel>
        </>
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
    <section>
      <PageHeader title={tr("Notifications")} subtitle={tr("{0} open {1}", total, tr(total === 1 ? "alert" : "alerts"))} />
      {total === 0 ? <Empty icon="bell">{tr("All quiet.")}</Empty> : (
        <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
          <Panel title={tr("Guests asking for help ({0})", requests.length)}>
            <div className="grid gap-2">
              {requests.length === 0 && <p className="text-sm text-muted">{tr("No calls right now.")}</p>}
              {requests.map((r) => (
                <Alert key={r.id} urgent icon={r.type === "bill" ? "bill" : "bell"} title={tr("Table {0} {1}", tableNo(r.table), tr(r.type === "bill" ? "asked for the bill" : "called a server"))} detail={tr("{0} min ago", minutesSince(r.at))}
                  action={<Button size="sm" disabled={busy} onClick={() => void done(r.id)}>{tr("Acknowledge")}</Button>} />
              ))}
            </div>
          </Panel>
          <Panel title={tr("New orders ({0})", fresh.length)}>
            <div className="grid gap-2">
              {fresh.length === 0 && <p className="text-sm text-muted">{tr("Every order has been accepted.")}</p>}
              {fresh.map((o) => (
                <Alert key={o.id} icon="orders" title={tr("New order {0} · Table {1}", o.number, tableNo(o.table))} detail={`${clock(o.placed_at)} · ${formatMoney(o.totals.total)}`}
                  action={<Button size="sm" variant="soft" onClick={() => go("/orders")}>{tr("View")}</Button>} />
              ))}
            </div>
          </Panel>
        </div>
      )}
    </section>
  );
}

interface Event { kind: "order" | "payment" | "refund" | "cancel"; who: string; what: string; where: string; amount: number | null; at: string }

/** The server writes these in English; show the known ones in the chosen language. */
function what(text: string) {
  const marked = /^marked (.+)$/.exec(text);
  if (marked) return tr("marked {0}", tr(marked[1]!));
  const paid = /^paid by (.+)$/.exec(text);
  return paid ? tr("paid by {0}", tr(paid[1]!)) : tr(text);
}
const KINDS = { order: ["Order", "primary"], payment: ["Payment", "success"], refund: ["Refund", "danger"], cancel: ["Cancelled", "danger"] } as const;

export function Activity() {
  const [events] = useLoad<Event[]>("/dashboard/activity", 15000);
  const [kind, setKind] = useState("");
  const shown = (events ?? []).filter((e) => !kind || e.kind === kind);
  return (
    <section>
      <PageHeader title={tr("Activity log")} subtitle={tr("Orders, payments, cancellations and refunds, newest first")} />
      <div className="mb-4">
        <Pills label={tr("Kind")} value={kind} onChange={setKind}
          items={[{ value: "", label: tr("Everything"), count: events?.length }, ...Object.entries(KINDS).map(([value, [label]]) => ({ value, label: tr(label), count: events?.filter((e) => e.kind === value).length }))]} />
      </div>
      {events && shown.length === 0 && <Empty icon="log">{tr("Nothing to show.")}</Empty>}
      {shown.length > 0 && (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[9rem_7rem_12rem_minmax(0,1fr)_minmax(0,1fr)_7rem] gap-3 border-b border-line bg-low px-4 py-2 text-xs font-medium text-muted lg:grid">
            <span>{tr("Time")}</span><span>{tr("Type")}</span><span>{tr("Who")}</span><span>{tr("What happened")}</span><span>{tr("Where")}</span><span className="text-right">{tr("Amount")}</span>
          </div>
          <ol className="divide-y divide-line">
            {shown.map((e, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-2.5 text-sm lg:grid-cols-[9rem_7rem_12rem_minmax(0,1fr)_minmax(0,1fr)_7rem] lg:items-center">
                <time className="font-mono text-xs text-muted max-lg:order-4 max-lg:text-right" dateTime={e.at}>{new Date(e.at).toLocaleString(localeFor(), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>
                <span className="max-lg:order-2 max-lg:justify-self-end"><Badge tone={KINDS[e.kind][1]}>{tr(KINDS[e.kind][0])}</Badge></span>
                <span className="truncate font-semibold max-lg:order-1">{e.who === "Guest" ? tr("Guest") : e.who}</span>
                <span className="max-lg:order-3">{what(e.what)}</span>
                <span className="truncate text-muted max-lg:order-5">{e.where}</span>
                <span className="df-price text-right max-lg:order-6">{e.amount !== null ? formatMoney(e.amount) : ""}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </section>
  );
}
