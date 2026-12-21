import { localeFor, tr } from "@dineflow/i18n";
import { useState } from "react";
import { Empty, PageHeader, Panel, Pills, Stat, Stats, money, useLoad } from "../kit";

interface Line {
  month: string;
  revenue: { subscriptions_minor: number; other_minor: number; total_minor: number };
  direct_costs_minor: number | null;
  gross_profit_minor: number | null;
  operating_costs_minor: number | null;
  net_profit_minor: number | null;
  margin_percent: number | null;
}
interface Report {
  currency: string; from: string; to: string; costs_set_up: boolean;
  months: Line[]; totals: Line;
  cash: { collected_minor: number };
  expenses: { incurred_paid_minor: number; incurred_unpaid_minor: number };
  previous: { from: string; to: string; revenue_minor: number; net_profit_minor: number | null };
  change: { revenue_percent: number | null; net_profit_percent: number | null };
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The period a preset means, as calendar dates. */
function presetRange(key: Preset): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (key) {
    case "last_month": return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case "quarter": return { from: iso(new Date(y, m - 2, 1)), to: iso(now) };
    case "year": return { from: iso(new Date(y, 0, 1)), to: iso(now) };
    default: return { from: iso(new Date(y, m, 1)), to: iso(now) };
  }
}
type Preset = "this_month" | "last_month" | "quarter" | "year";
const PRESETS: { value: Preset; label: string }[] = [
  { value: "this_month", label: "This month" }, { value: "last_month", label: "Last month" },
  { value: "quarter", label: "Last 3 months" }, { value: "year", label: "This year" },
];

const monthName = (key: string) => (key === "total" ? tr("Total") : new Date(`${key}-01T12:00:00`).toLocaleDateString(localeFor(), { month: "short", year: "numeric" }));
const pct = (v: number | null) => (v === null ? "–" : `${v > 0 ? "+" : ""}${v}%`);

/** Earned revenue, costs and profit for a period. Costs are counted when incurred. Cash collected is shown beside it, never added. */
export function ProfitLoss() {
  const [preset, setPreset] = useState<Preset>("this_month");
  const range = presetRange(preset);
  const [report] = useLoad<Report>(`/platform/finance/profit-loss?from=${range.from}&to=${range.to}`);
  if (!report) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;
  const m = (v: number | null) => (v === null ? tr("Not set up yet") : money(v, report.currency));
  const t = report.totals;
  const costsOff = !report.costs_set_up;

  return (
    <>
      <PageHeader title={tr("Profit and loss")} subtitle={tr("What DineFlow earned, what it cost, and what was left.")}
        action={<Pills label={tr("Period")} value={preset} onChange={setPreset} items={PRESETS.map((p) => ({ value: p.value, label: tr(p.label) }))} />} />

      <Stats>
        <Stat label={tr("Earned revenue")} value={money(t.revenue.total_minor, report.currency)} hint={tr("Change from the period before: {0}", pct(report.change.revenue_percent))} icon="cash" />
        <Stat label={tr("Gross profit")} value={m(t.gross_profit_minor)} hint={tr("Revenue less direct costs")} icon="chart" tone="secondary" />
        <Stat label={tr("Net profit")} value={m(t.net_profit_minor)} hint={costsOff ? tr("Enter costs in Revenue and expenses to see profit") : tr("Change from the period before: {0}", pct(report.change.net_profit_percent))} icon="coin" tone="success" />
        <Stat label={tr("Margin")} value={t.margin_percent === null ? "–" : `${t.margin_percent}%`} hint={tr("Net profit as a share of revenue")} icon="chart" tone="accent" />
      </Stats>

      <Panel title={tr("By month")} flush className="mb-4">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[60rem] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted"><tr>
              <th className="px-4 py-2.5 font-medium">{tr("Month")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Subscriptions")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Other revenue")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Revenue")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Direct costs")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Gross profit")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Operating costs")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Net profit")}</th>
              <th className="px-4 py-2.5 text-right font-medium">{tr("Margin")}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {[...report.months, t].map((row) => (
                <tr key={row.month} className={row.month === "total" ? "font-semibold" : ""}>
                  <td className="px-4 py-2.5">{monthName(row.month)}</td>
                  <td className="df-price px-2 py-2.5 text-right">{money(row.revenue.subscriptions_minor, report.currency)}</td>
                  <td className="df-price px-2 py-2.5 text-right">{money(row.revenue.other_minor, report.currency)}</td>
                  <td className="df-price px-2 py-2.5 text-right">{money(row.revenue.total_minor, report.currency)}</td>
                  <td className="df-price px-2 py-2.5 text-right">{row.direct_costs_minor === null ? "–" : money(row.direct_costs_minor, report.currency)}</td>
                  <td className="df-price px-2 py-2.5 text-right">{row.gross_profit_minor === null ? "–" : money(row.gross_profit_minor, report.currency)}</td>
                  <td className="df-price px-2 py-2.5 text-right">{row.operating_costs_minor === null ? "–" : money(row.operating_costs_minor, report.currency)}</td>
                  <td className="df-price px-2 py-2.5 text-right">{row.net_profit_minor === null ? "–" : money(row.net_profit_minor, report.currency)}</td>
                  <td className="px-4 py-2.5 text-right">{row.margin_percent === null ? "–" : `${row.margin_percent}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {report.months.length === 0 && <Empty icon="chart">{tr("Nothing in this period yet.")}</Empty>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={tr("Cash and costs")}>
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">{tr("Cash collected in this period")}</dt><dd className="df-price">{money(report.cash.collected_minor, report.currency)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{tr("Costs incurred and paid")}</dt><dd className="df-price">{costsOff ? tr("Not set up yet") : money(report.expenses.incurred_paid_minor, report.currency)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{tr("Costs incurred, not yet paid")}</dt><dd className="df-price">{costsOff ? tr("Not set up yet") : money(report.expenses.incurred_unpaid_minor, report.currency)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{tr("Compared with {0} to {1}", report.previous.from, report.previous.to)}</dt><dd className="df-price">{money(report.previous.revenue_minor, report.currency)}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-muted">{tr("Cash is not profit. Money still owed by restaurants is on Invoices.")}</p>
        </Panel>
        <Panel title={tr("How these are worked out")}>
          <ul className="grid gap-2 text-sm">
            <li><b>{tr("Subscriptions")}:</b> {tr("each invoice is spread evenly over its paid period, and only the days it was served are earned. A plan change ends the old period on the day the new one starts, and a cancellation stops service that day. Unused days are not earned.")}</li>
            <li><b>{tr("Other revenue")}:</b> {tr("setup, add-on and other invoices on the day issued, and other income on the day received.")}</li>
            <li><b>{tr("Direct costs")}:</b> {tr("expenses in categories marked direct, such as hosting, AI usage and SMS, on the day incurred.")}</li>
            <li><b>{tr("Gross profit")}</b> = {tr("revenue − direct costs")}.</li>
            <li><b>{tr("Operating costs")}:</b> {tr("all other expenses, on the day incurred.")}</li>
            <li><b>{tr("Net profit")}</b> = {tr("gross profit − operating costs")}. {tr("Transfers between accounts and profit distributions are not costs.")}</li>
            <li><b>{tr("Margin")}</b> = {tr("net profit ÷ revenue.")}</li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
