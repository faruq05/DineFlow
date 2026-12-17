import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Overview as OverviewData } from "../types";
import { DailyChart, Empty, NotTracked, PageHeader, Panel, Pills, Stat, Stats, Trend, flagText, money, num, periodItems, rulesText, trendText, useLoad, type Days } from "../kit";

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
                    <Link to={`/restaurants/${r.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-primary">{r.name}</Link>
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
