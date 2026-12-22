import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Field, Sheet } from "@dineflow/ui";
import { Empty, PageHeader, Panel, Stat, Stats, money, num, useLoad, ToneBars } from "../kit";

interface Row { restaurant_id: string; restaurant: string; ai_calls: number; ai_tokens: number; sms_sent: number; ai_cost_minor: number | null; sms_cost_minor: number | null }
interface Usage {
  month: string; currency: string; restaurants: Row[]; whatsapp: number;
  totals: { ai_calls: number; ai_tokens: number; sms_sent: number; ai_cost_minor: number | null; sms_cost_minor: number | null };
  recorded_costs: { ai_minor: number; messaging_minor: number; hosting_minor: number };
}
interface Log { at: string; label: string; input_tokens?: number; output_tokens?: number; status?: string; estimated?: boolean }

/** What each restaurant used in a month, what that probably cost, and what was actually recorded. Counts open their log rows. */
export function Usage() {
  const [month, setMonth] = useState("");
  const [data] = useLoad<Usage>(`/platform/usage${month ? `?month=${month}` : ""}`);
  const [open, setOpen] = useState<{ kind: "ai" | "sms"; row: Row } | null>(null);
  if (!data) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;
  const c = (v: number | null) => (v === null ? tr("Set a unit cost in Settings") : money(v, data.currency));
  const estimated = data.totals.ai_cost_minor === null || data.totals.sms_cost_minor === null ? null : data.totals.ai_cost_minor + data.totals.sms_cost_minor;

  return (
    <>
      <PageHeader title={tr("Usage and platform costs")} subtitle={tr("What each restaurant used, what it probably cost, and what was recorded.")}
        action={<div className="w-40"><Field label={tr("Month")} type="month" value={month || data.month} onChange={(e) => setMonth(e.target.value)} /></div>} />
      <Stats>
        <Stat label={tr("AI calls")} value={num(data.totals.ai_calls)} hint={tr("{0} tokens", num(data.totals.ai_tokens))} icon="spark" />
        <Stat label={tr("SMS codes sent")} value={num(data.totals.sms_sent)} hint={tr("{0} WhatsApp messages sent", num(data.whatsapp))} icon="bell" tone="secondary" />
        <Stat label={tr("Estimated usage cost")} value={estimated === null ? tr("Not set up yet") : money(estimated, data.currency)} hint={tr("Counts times the unit costs in Settings")} icon="coin" tone="accent" />
        <Stat label={tr("Recorded costs")} value={money(data.recorded_costs.ai_minor + data.recorded_costs.messaging_minor + data.recorded_costs.hosting_minor, data.currency)} hint={tr("AI, messaging and hosting expenses this month")} icon="cash" tone="success" />
      </Stats>

      {data.restaurants.length > 0 && data.totals.ai_calls > 0 && (
        <Panel title={tr("AI calls by restaurant")} className="mb-4">
          <ToneBars rows={data.restaurants.map((r, i) => ({ label: r.restaurant, value: r.ai_calls, shown: num(r.ai_calls), tone: (["primary", "success", "warning", "info", "danger"] as const)[i % 5] }))} />
        </Panel>
      )}

      <Panel title={tr("By restaurant")} flush className="mb-4">
        {data.restaurants.length === 0 ? <Empty icon="chart">{tr("No usage in this month.")}</Empty> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr>
              <th className="px-4 py-2 font-medium">{tr("Restaurant")}</th>
              <th className="px-2 py-2 text-right font-medium">{tr("AI calls")}</th>
              <th className="px-2 py-2 text-right font-medium">{tr("AI tokens")}</th>
              <th className="px-2 py-2 text-right font-medium">{tr("SMS codes")}</th>
              <th className="px-4 py-2 text-right font-medium">{tr("Estimated cost")}</th>
            </tr></thead>
            <tbody>
              {data.restaurants.map((r) => (
                <tr key={r.restaurant_id} className="border-t border-line">
                  <td className="px-4 py-2">{r.restaurant}</td>
                  <td className="px-2 py-2 text-right"><button type="button" className="df-price underline decoration-dotted underline-offset-4" onClick={() => setOpen({ kind: "ai", row: r })}>{num(r.ai_calls)}</button></td>
                  <td className="df-price px-2 py-2 text-right">{num(r.ai_tokens)}</td>
                  <td className="px-2 py-2 text-right"><button type="button" className="df-price underline decoration-dotted underline-offset-4" onClick={() => setOpen({ kind: "sms", row: r })}>{num(r.sms_sent)}</button></td>
                  <td className="df-price px-4 py-2 text-right">{r.ai_cost_minor === null || r.sms_cost_minor === null ? "–" : money(r.ai_cost_minor + r.sms_cost_minor, data.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title={tr("Estimated against recorded")}>
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between"><dt className="text-muted">{tr("AI usage, estimated")}</dt><dd className="df-price">{c(data.totals.ai_cost_minor)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{tr("AI usage, recorded as expenses")}</dt><dd className="df-price">{money(data.recorded_costs.ai_minor, data.currency)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{tr("SMS, estimated")}</dt><dd className="df-price">{c(data.totals.sms_cost_minor)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{tr("Messaging, recorded as expenses")}</dt><dd className="df-price">{money(data.recorded_costs.messaging_minor, data.currency)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">{tr("Hosting, recorded as expenses")}</dt><dd className="df-price">{money(data.recorded_costs.hosting_minor, data.currency)}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-muted">{tr("Estimates are for planning. Only costs entered in Revenue and expenses reach the profit and loss.")}</p>
      </Panel>

      {open && <LogSheet kind={open.kind} row={open.row} month={data.month} onClose={() => setOpen(null)} />}
    </>
  );
}

function LogSheet({ kind, row, month, onClose }: { kind: "ai" | "sms"; row: Row; month: string; onClose: () => void }) {
  const [log] = useLoad<Log[]>(`/platform/usage/records?kind=${kind}&restaurant_id=${row.restaurant_id}&month=${month}`);
  return (
    <Sheet open onClose={onClose} title={`${row.restaurant} · ${kind === "ai" ? tr("AI calls") : tr("SMS codes")}`} side="center">
      {!log ? <p className="text-sm text-muted">{tr("Loading…")}</p> : log.length === 0 ? <p className="text-sm text-muted">{tr("No records in this period.")}</p> : (
        <ul className="divide-y divide-line text-sm">
          {log.map((r, i) => (
            <li key={i} className="flex justify-between gap-3 py-2">
              <span>{r.at}<span className="block text-xs text-muted">{r.label}{r.status ? ` · ${r.status}` : ""}</span></span>
              {r.input_tokens !== undefined && <span className="df-price text-right">{num((r.input_tokens ?? 0) + (r.output_tokens ?? 0))}{r.estimated ? " ~" : ""}</span>}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
