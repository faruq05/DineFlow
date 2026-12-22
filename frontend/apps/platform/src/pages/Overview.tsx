import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Overview as OverviewData } from "../types";
import { DailyChart, StateBadge, dateText, Empty, NotTracked, PageHeader, Panel, Pills, Stat, Stats, Trend, flagText, money, num, periodItems, rulesText, trendText, useLoad, type Days } from "../kit";

/** The whole platform at a glance. Every figure comes from real records; what cannot be measured yet is listed as such. */
export function Overview() {
  const [days, setDays] = useState<Days>(30);
  const [metric, setMetric] = useState<"orders" | "sales">("orders");
  const [currency, setCurrency] = useState<string | null>(null);
  const [data] = useLoad<OverviewData>(`/platform/overview?days=${days}`, 60000);

  const header = (
    <PageHeader title={tr("Platform overview")} subtitle={tr("Every restaurant on DineFlow, for the last {0} days", days)}
      action={<Pills label={tr("Period")} value={days} onChange={setDays} items={periodItems()} />} />
  );
  if (!data) return <>{header}<p role="status" className="text-sm text-muted">{tr("Loading…")}</p></>;

  const sales = data.sales.find((s) => s.currency === currency) ?? data.sales[0];
  const attentionCount = new Set(data.attention.map((a) => a.restaurant.id)).size;
  const chart = data.daily.map((d) => ({ date: d.date, value: metric === "orders" ? d.orders : sales ? d.sales[sales.currency] ?? 0 : 0 }));
  const format = (n: number) => (metric === "orders" || !sales ? num(n) : money(n, sales.currency));
  const salesPercent = sales && sales.previous_period > 0 ? Math.round(((sales.in_period - sales.previous_period) / sales.previous_period) * 100) : null;
  const ordersPercent = data.orders.previous_period > 0 ? Math.round(((data.orders.in_period - data.orders.previous_period) / data.orders.previous_period) * 100) : null;

  return (
    <>
      {header}
      {data.finance && <FinanceSection f={data.finance} days={days} />}
      <Stats>
        <Stat icon="home" label={tr("Restaurants")} value={num(data.restaurants.total)} hint={tr("{0} active, {1} suspended", data.restaurants.active, data.restaurants.suspended)} />
        <Stat icon="orders" tone="success" label={tr("Orders in {0} days", days)} value={num(data.orders.in_period)} hint={trendText(ordersPercent)} />
        <Stat icon="coin" tone="secondary" label={sales && data.sales.length > 1 ? tr("Sales ({0})", sales.currency) : tr("Sales")} value={sales ? money(sales.in_period, sales.currency) : "–"}
          hint={sales ? trendText(salesPercent) : tr("No sales yet")} />
        <Stat icon="clock" tone="accent" label={tr("Orders today")} value={num(data.orders.today)} hint={sales ? tr("Sales today {0}", money(sales.today, sales.currency)) : undefined} />
      </Stats>
      <Stats>
        <Stat icon="plus" label={tr("New restaurants")} value={num(data.restaurants.new_in_period)} hint={tr("Joined in the last {0} days", days)} />
        <Stat icon="bell" tone="danger" label={tr("Need attention")} value={num(attentionCount)} hint={tr("{0} with no recent orders", data.restaurants.inactive)} />
        <Stat icon="heart" tone="secondary" label={tr("Guest rating")} value={data.reviews.average === null ? "–" : String(data.reviews.average)} hint={data.reviews.count ? tr("{0} reviews", num(data.reviews.count)) : tr("No reviews yet")} />
        <Stat icon="spark" label={tr("AI waiter requests")} value={num(data.ai.requests)}
          hint={data.ai.requests ? tr("{0} failed · {1} tokens", num(data.ai.failed), num(data.ai.tokens_in + data.ai.tokens_out)) : tr("No AI use yet")} />
      </Stats>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
        <div className="grid min-w-0 gap-4">
          <Panel title={metric === "orders" ? tr("Orders per day") : tr("Sales per day")} action={
            <div className="flex flex-wrap items-center gap-2">
              {data.sales.length > 1 && <Pills label={tr("Currency")} value={sales?.currency ?? ""} onChange={setCurrency} items={data.sales.map((s) => ({ value: s.currency, label: s.currency }))} />}
              <Pills label={tr("Show")} value={metric} onChange={setMetric} items={[{ value: "orders", label: tr("Orders") }, { value: "sales", label: tr("Sales") }]} />
            </div>
          }>
            <DailyChart days={chart} format={format} label={metric === "orders" ? tr("Orders per day") : tr("Sales per day")} />
            <p className="mt-3 text-xs text-muted">
              {tr("Sales means the total of every order that was not cancelled. Days follow {0} time.", data.timezone)}
              {data.sales.length > 1 && ` ${tr("Money is never added across currencies.")}`}
            </p>
          </Panel>

          <Panel title={tr("Busiest restaurants")} flush action={<Link to="/restaurants" className="text-sm font-medium text-primary underline">{tr("See all")}</Link>}>
            {data.ranking.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No orders in this period yet.")}</p> : (
              <ol className="divide-y divide-line">
                {data.ranking.map((r, i) => (
                  <li key={r.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-low text-xs font-semibold">{i + 1}</span>
                    <span className="min-w-0 flex-1">
                      <Link to={`/restaurants/${r.id}`} className="block truncate font-medium hover:text-primary">{r.name}</Link>
                      {/* Orders compared with the busiest restaurant in the list; the number is beside it. */}
                      <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-high">
                        <span className="block h-full rounded-r-[4px] bg-primary/70" style={{ width: `${(r.orders / Math.max(1, ...data.ranking.map((x) => x.orders))) * 100}%` }} />
                      </span>
                    </span>
                    <span className="df-price">{tr("{0} orders", num(r.orders))}</span>
                    <span className="df-price hidden w-28 text-right sm:block">{money(r.sales, r.currency)}</span>
                    <span className="w-14 text-right"><Trend percent={r.trend_percent} /></span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="grid min-w-0 gap-4">
          <Panel title={tr("Needs attention")} flush>
            {data.attention.length === 0 ? <p className="p-4 text-sm text-muted">{tr("Nothing needs attention right now.")}</p> : (
              <ul className="divide-y divide-line">
                {data.attention.map((a, i) => (
                  <li key={`${a.restaurant.id}-${a.kind}-${i}`}>
                    <Link to={`/restaurants/${a.restaurant.id}`} className="block px-4 py-3 text-sm hover:bg-low">
                      <span className="block font-medium">{a.restaurant.name}</span>
                      <span className="text-danger">{flagText(a)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <details className="border-t border-line px-4 py-3 text-xs text-muted">
              <summary className="cursor-pointer font-medium text-fg">{tr("When does a warning appear?")}</summary>
              <ul className="mt-2 grid list-disc gap-1 pl-4">{rulesText(data.rules).map((t) => <li key={t}>{t}</li>)}</ul>
              <p className="mt-2">{tr("Suspended restaurants never raise warnings.")}</p>
            </details>
          </Panel>

          <Panel title={tr("Not tracked yet")}>
            <p className="mb-3 text-xs text-muted">{tr("DineFlow does not measure these yet, so no number is shown instead of a made-up one.")}</p>
            <NotTracked keys={data.unavailable} />
          </Panel>
        </div>
      </div>
      {data.restaurants.total === 0 && <Empty icon="table">{tr("No restaurants yet. Add the first one from the Restaurants page.")}</Empty>}
    </>
  );
}


/** Money figures from invoices, payments and subscriptions. Expenses and profit appear once the company books are set up. */
function FinanceSection({ f, days }: { f: NonNullable<OverviewData["finance"]>; days: number }) {
  const c = f.currency;
  return (
    <section aria-label={tr("DineFlow finances")} className="mb-6">
      <Stats>
        <Stat icon="coin" label={tr("Monthly recurring revenue")} value={money(f.mrr_minor, c)} hint={tr("{0} a year at this rate", money(f.arr_minor, c))} />
        <Stat icon="check" tone="success" label={tr("Collected in {0} days", days)} value={money(f.collected_in_period_minor, c)} hint={tr("{0} collected in total", money(f.collected_total_minor, c))} />
        <Stat icon="bill" tone="accent" label={tr("Outstanding")} value={money(f.outstanding_minor, c)} hint={f.overdue_minor > 0 ? tr("{0} of it overdue", money(f.overdue_minor, c)) : tr("Nothing overdue")} />
        <Stat icon="card" tone="secondary" label={tr("Active subscriptions")} value={num(f.subscriptions.active)}
          hint={tr("{0} past due · {1} restaurants without a plan", f.subscriptions.past_due, f.subscriptions.restaurants_without)} />
      </Stats>
      <Stats>
        <Stat icon="cash" tone="danger" label={tr("Total expenses")} value={f.expenses_minor === null ? "–" : money(f.expenses_minor, c)} hint={f.expenses_minor === null ? tr("Not set up yet. Appears once expenses are recorded.") : undefined} />
        <Stat icon="chart" tone="success" label={tr("Net profit")} value={f.net_profit_minor === null ? "–" : money(f.net_profit_minor, c)} hint={f.net_profit_minor === null ? tr("Needs revenue and expenses on record.") : undefined} />
      </Stats>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={tr("Upcoming renewals")} flush>
          {f.upcoming_renewals.length === 0 ? <p className="p-4 text-sm text-muted">{tr("None in the next 14 days.")}</p> : (
            <ul className="divide-y divide-line">
              {f.upcoming_renewals.map((r, i) => (
                <li key={i} className="flex justify-between gap-2 px-4 py-2.5 text-sm"><span className="min-w-0"><Link to={`/restaurants/${r.restaurant_id}`} className="block truncate text-primary underline">{r.restaurant}</Link><span className="text-xs text-muted">{r.plan} · {dateText(r.period_end)}{r.ending ? ` · ${tr("ending")}` : ""}</span></span><span className="df-price">{money(r.price_minor, c)}</span></li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={tr("Overdue invoices")} flush>
          {f.overdue_invoices.length === 0 ? <p className="p-4 text-sm text-muted">{tr("Nothing overdue.")}</p> : (
            <ul className="divide-y divide-line">
              {f.overdue_invoices.map((i) => (
                <li key={i.id} className="flex justify-between gap-2 px-4 py-2.5 text-sm"><span className="min-w-0"><Link to={`/restaurants/${i.restaurant_id}`} className="block truncate text-primary underline">{i.restaurant}</Link><span className="text-xs text-muted">{i.number} · {tr("due {0}", dateText(i.due_at))}</span></span><span className="df-price">{money(i.total_minor, c)}</span></li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={tr("Recent payments")} flush>
          {f.recent_payments.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No payments yet.")}</p> : (
            <ul className="divide-y divide-line">
              {f.recent_payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-2 px-4 py-2.5 text-sm"><span className="min-w-0"><span className="block truncate">{p.restaurant}</span><span className="text-xs text-muted">{p.invoice} · {dateText(p.at)}</span></span><span className="df-price">{money(p.amount_minor, c)}</span></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title={tr("Recent registrations")} className="mt-4" flush>
        {f.recent_registrations.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No restaurants yet.")}</p> : (
          <ul className="divide-y divide-line">
            {f.recent_registrations.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"><Link to={`/restaurants/${r.id}`} className="truncate text-primary underline">{r.name}</Link><span className="flex items-center gap-3 text-xs text-muted">{dateText(r.at)}<StateBadge status={r.subscribed ? "active" : "open"} /></span></li>
            ))}
          </ul>
        )}
      </Panel>
    </section>
  );
}
