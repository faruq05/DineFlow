import { localeFor, tr } from "@dineflow/i18n";
import { useState } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Button, Card, Field, Select, Sheet } from "@dineflow/ui";
import { api } from "../api";
import { PageHeader, Panel, useAction, useLoad } from "../kit";
import { Updates } from "./Support";

type ReqStatus = "pending" | "clarification" | "awaiting_payment" | "payment_confirmed" | "completed" | "rejected" | "withdrawn";
interface Plan { id: number; name: string; description: string | null; features: string[]; prices: Record<string, number>; limits: Record<string, number | null> }
interface Overview {
  currency: string;
  subscription: { plan: string; interval: string; status: string; price_minor: number; monthly_minor: number; started_at: string; period_start: string; period_end: string; cancel_at_period_end: boolean } | null;
  plan: Plan | null;
  invoices: { id: string; number: string; status: string; total_minor: number; balance_minor: number; issued_at: string; due_at: string; paid_at: string | null; period_start: string | null; period_end: string | null }[];
  history: { type: string; plan: string | null; price_minor: number | null; at: string }[];
  open_request: Req | null;
}
interface Req { id: string; number: string; type: string; plan: string | null; interval: string | null; status: ReqStatus; details: string | null; approved_price_minor: number | null; decision_note: string | null; created_at: string; processed_at: string | null }
interface ReqDetail extends Req { invoice: { number: string; status: string; total_minor: number; balance_minor: number; due_at: string } | null; events: { side: string; actor: string; type: string; body: string | null; at: string }[]; currency: string }

const LIMITS: Record<string, string> = { staff_accounts: "Staff accounts", tables: "Tables", menu_items: "Menu items", orders_per_month: "Orders per month", ai_requests_per_month: "AI waiter requests per month", sms_per_month: "SMS per month" };
const FEATURES: Record<string, string> = { ai_waiter: "AI waiter", coupons: "Coupons", follow_up: "Follow-up emails", reports: "Daily reports", custom_theme: "Custom theme" };
const INTERVALS: Record<string, string> = { month: "Monthly", quarter: "Every 3 months", year: "Yearly" };
const TYPES: Record<string, string> = { renewal: "Renewal", upgrade: "Upgrade", downgrade: "Downgrade", custom: "Custom plan" };
const STATUS: Record<ReqStatus, { label: string; tone: "primary" | "warning" | "success" | "neutral" | "danger" | "accent" }> = {
  pending: { label: "Waiting for DineFlow", tone: "primary" },
  clarification: { label: "DineFlow has a question", tone: "warning" },
  awaiting_payment: { label: "Approved: payment needed", tone: "accent" },
  payment_confirmed: { label: "Paid: being applied", tone: "accent" },
  completed: { label: "Done", tone: "success" },
  rejected: { label: "Not approved", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};
const EVENT: Record<string, string> = { submitted: "Request sent", reply: "Your reply", clarification: "Question from DineFlow", approved: "Approved", rejected: "Not approved", payment_confirmed: "Payment confirmed", processed: "Subscription updated", withdrawn: "Withdrawn" };
const HISTORY: Record<string, string> = { created: "Subscription started", renewed: "Renewed", upgraded: "Upgraded", downgraded: "Downgraded", changed: "Changed", canceled: "Cancelled", cancel_scheduled: "Set to end", cancel_undone: "Ending undone", past_due: "Payment overdue", recovered: "Back in good standing" };
const day = (iso: string | null) => (iso ? new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`).toLocaleDateString(localeFor(), { dateStyle: "medium" }) : "–");

export function Subscription({ onRead }: { onRead: () => void }) {
  const [data, reload] = useLoad<Overview>("/dashboard/help/subscription", 20000);
  const [requests, reloadRequests] = useLoad<Req[]>("/dashboard/help/requests", 20000);
  const [asking, setAsking] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(new URLSearchParams(window.location.search).get("pay"));
  const pay = useAction();
  if (!data) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;
  const m = (minor: number) => formatMoney(minor, data.currency, localeFor());
  const sub = data.subscription;
  const refresh = () => { void reload(); void reloadRequests(); onRead(); };

  return (
    <>
      <PageHeader title={tr("Subscription")} subtitle={tr("Your plan, what you pay and what you have asked DineFlow for.")}
        action={<Button disabled={!!data.open_request} onClick={() => setAsking(true)}>{tr("Request a change")}</Button>} />
      <Updates onRead={onRead} />
      {data.open_request && (
        <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 border-primary/40 p-4">
          <div className="min-w-0 text-sm"><p className="font-semibold">{tr("{0} request {1} is open", tr(TYPES[data.open_request.type] ?? data.open_request.type), data.open_request.number)}</p>
            <p className="text-muted">{tr(STATUS[data.open_request.status].label)}. {tr("Your plan does not change until DineFlow has approved it and your payment is confirmed.")}</p></div>
          <Button variant="outline" size="sm" onClick={() => setOpened(data.open_request!.id)}>{tr("Open")}</Button>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={tr("Current plan")}>
          {!sub ? <p className="text-sm text-muted">{tr("You have no active subscription. Ask DineFlow to start one with Request a change.")}</p> : (
            <dl className="grid gap-2 text-sm">
              <div className="flex items-center justify-between"><dt className="text-muted">{tr("Plan")}</dt><dd className="font-semibold">{sub.plan} <Badge tone={sub.status === "past_due" ? "danger" : "success"}>{sub.status === "past_due" ? tr("Payment overdue") : tr("Active")}</Badge></dd></div>
              <div className="flex justify-between"><dt className="text-muted">{tr("Price")}</dt><dd className="df-price">{m(sub.price_minor)} · {tr(INTERVALS[sub.interval] ?? sub.interval)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{tr("About per month")}</dt><dd className="df-price">{m(sub.monthly_minor)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{tr("Current period")}</dt><dd>{day(sub.period_start)} – {day(sub.period_end)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{tr("Expires")}</dt><dd className="font-semibold">{sub.cancel_at_period_end ? tr("Ends on {0}", day(sub.period_end)) : tr("Renews on {0}", day(sub.period_end))}</dd></div>
            </dl>
          )}
        </Panel>
        <Panel title={tr("What is included")}>
          {!data.plan ? <p className="text-sm text-muted">–</p> : (
            <div className="grid gap-3 text-sm">
              <ul className="flex flex-wrap gap-2">{data.plan.features.map((f) => <li key={f}><Badge tone="primary">{tr(FEATURES[f] ?? f)}</Badge></li>)}{data.plan.features.length === 0 && <li className="text-muted">{tr("Core features")}</li>}</ul>
              <ul className="grid gap-1">{Object.entries(data.plan.limits).map(([k, v]) => <li key={k} className="flex justify-between"><span className="text-muted">{tr(LIMITS[k] ?? k)}</span><span>{v === null ? tr("Unlimited") : v}</span></li>)}</ul>
            </div>
          )}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title={tr("Your requests")} flush>
          {!requests || requests.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No requests yet.")}</p> : (
            <ul className="divide-y divide-line">
              {requests.map((r) => (
                <li key={r.id}><button type="button" onClick={() => setOpened(r.id)} className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left text-sm hover:bg-fg/4">
                  <span className="font-mono text-xs text-muted">{r.number}</span><span className="flex-1">{tr(TYPES[r.type] ?? r.type)}{r.plan ? ` · ${r.plan}` : ""}</span>
                  <Badge tone={STATUS[r.status].tone}>{tr(STATUS[r.status].label)}</Badge><span className="w-full text-xs text-muted sm:w-auto">{day(r.created_at)}</span>
                </button></li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={tr("Subscription history")} flush>
          {data.history.length === 0 ? <p className="p-4 text-sm text-muted">{tr("Nothing yet.")}</p> : (
            <ul className="divide-y divide-line text-sm">
              {data.history.map((h, i) => <li key={i} className="flex justify-between gap-3 px-4 py-2.5"><span>{tr(HISTORY[h.type] ?? h.type)}{h.plan ? ` · ${h.plan}` : ""}</span><span className="text-xs text-muted">{day(h.at)}</span></li>)}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={tr("Invoices and payments")} className="mt-4" flush>
        {data.invoices.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No invoices yet.")}</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted"><tr><th className="px-4 py-2.5 font-medium">{tr("Invoice")}</th><th className="px-2 py-2.5 font-medium">{tr("Period")}</th><th className="px-2 py-2.5 text-right font-medium">{tr("Total")}</th><th className="px-2 py-2.5 text-right font-medium">{tr("Still to pay")}</th><th className="px-2 py-2.5 font-medium">{tr("Status")}</th><th className="px-4 py-2.5" /></tr></thead>
            <tbody className="divide-y divide-line">
              {data.invoices.map((i) => (
                <tr key={i.number}><td className="px-4 py-2.5 font-mono text-xs">{i.number}</td><td className="px-2 py-2.5 text-muted">{i.period_start ? `${day(i.period_start)} – ${day(i.period_end)}` : day(i.issued_at)}</td>
                  <td className="df-price px-2 py-2.5 text-right">{m(i.total_minor)}</td><td className="df-price px-2 py-2.5 text-right">{i.balance_minor ? m(i.balance_minor) : "–"}</td>
                  <td className="px-2 py-2.5"><Badge tone={i.status === "paid" ? "success" : "warning"}>{i.status === "paid" ? tr("Paid") : tr("Unpaid")}</Badge></td>
                  <td className="px-4 py-2.5 text-right">{i.balance_minor > 0 && <Button size="sm" variant="outline" loading={pay.busy} onClick={() => void pay.run(async () => { const r = await api<{ data: { id: string } }>(`/dashboard/help/invoices/${i.id}/pay`, { method: "POST" }); setPaying(r.data.id); })}>{tr("Pay online")}</Button>}</td></tr>
              ))}
            </tbody>
          </table></div>
        )}
      </Panel>
      <p className="mt-3 text-xs text-muted">{tr("Payments are made to DineFlow directly. When DineFlow has received yours, it is confirmed here.")}</p>

      {asking && <RequestSheet currency={data.currency} currentPlan={sub?.plan ?? null} hasSub={!!sub} onClose={() => setAsking(false)} onDone={() => { setAsking(false); refresh(); }} />}
      {opened && <RequestSheetDetail id={opened} onClose={() => setOpened(null)} onChanged={refresh} />}
      {paying && <PaySheet id={paying} currency={data.currency} onClose={() => { setPaying(null); refresh(); }} />}
    </>
  );
}

function RequestSheet({ currency, hasSub, currentPlan, onClose, onDone }: { currency: string; hasSub: boolean; currentPlan: string | null; onClose: () => void; onDone: () => void }) {
  const [plans] = useLoad<Plan[]>("/dashboard/help/plans");
  const [f, setF] = useState({ type: hasSub ? "renewal" : "upgrade", plan: "", interval: "month", details: "" });
  const { run, busy } = useAction();
  const needsPlan = f.type === "upgrade" || f.type === "downgrade";
  const types = hasSub ? ["renewal", "upgrade", "downgrade", "custom"] : ["renewal", "custom"];
  const chosen = plans?.find((p) => String(p.id) === f.plan);
  const intervals = Object.keys(chosen?.prices ?? { month: 0, quarter: 0, year: 0 });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api("/dashboard/help/requests", { method: "POST", body: { type: f.type, plan_id: f.plan ? Number(f.plan) : null, interval: f.type === "custom" && !f.plan ? null : f.interval, details: f.details || null } });
      onDone();
    }, "Request sent");
  };
  return (
    <Sheet open onClose={onClose} title={tr("Request a change")} side="right">
      <form className="grid gap-3" onSubmit={submit}>
        <Select label={tr("What do you need?")} value={f.type} onChange={(v) => setF({ ...f, type: v, plan: "" })} options={types.map((t) => ({ value: t, label: tr(TYPES[t]!) }))} />
        {(needsPlan || f.type === "custom" || (f.type === "renewal" && !hasSub)) && (
          <Select label={tr("Plan")} value={f.plan} onChange={(v) => setF({ ...f, plan: v })} options={[{ value: "", label: needsPlan || !hasSub ? tr("Choose a plan") : tr("No preference") }, ...(plans ?? []).map((p) => ({ value: String(p.id), label: p.name }))]} />
        )}
        {(needsPlan || !hasSub || (f.type === "custom" && f.plan)) && (
          <Select label={tr("Billing period")} value={f.interval} onChange={(v) => setF({ ...f, interval: v })} options={intervals.map((i) => ({ value: i, label: tr(INTERVALS[i] ?? i) }))} />
        )}
        {chosen && f.interval in chosen.prices && <p className="text-sm">{tr("List price: {0}", formatMoney(chosen.prices[f.interval]!, currency, localeFor()))}<span className="text-xs text-muted"> {tr("DineFlow confirms the final price when it approves your request.")}</span></p>}
        {f.type === "renewal" && hasSub && <p className="text-sm text-muted">{tr("Renew {0} for the next period at your current price.", currentPlan ?? "")}</p>}
        <label className="grid gap-1 text-sm font-medium">{f.type === "custom" ? tr("Tell us what you need") : tr("Note for DineFlow (optional)")}
          <textarea required={f.type === "custom"} minLength={f.type === "custom" ? 10 : undefined} rows={4} maxLength={2000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} className="rounded-md border border-line bg-surface p-3 font-normal focus:border-primary" />
        </label>
        <p className="rounded-md bg-fg/6 p-3 text-xs">{tr("Sending a request does not change your plan. DineFlow reviews it, sends an invoice, and updates your plan after your payment is confirmed.")}</p>
        <Button type="submit" loading={busy} disabled={needsPlan && !f.plan}>{tr("Send request")}</Button>
      </form>
    </Sheet>
  );
}

function RequestSheetDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [r, reload] = useLoad<ReqDetail>(`/dashboard/help/requests/${id}`, 15000);
  const [reply, setReply] = useState("");
  const { run, busy } = useAction();
  const done = async () => { await reload(); onChanged(); };
  return (
    <Sheet open onClose={onClose} title={r ? `${r.number} · ${tr(TYPES[r.type] ?? r.type)}` : tr("Request")} side="right">
      {!r ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-4 text-sm">
          <div className="flex flex-wrap items-center gap-2"><Badge tone={STATUS[r.status].tone}>{tr(STATUS[r.status].label)}</Badge>{r.plan && <span>{r.plan}{r.interval ? ` · ${tr(INTERVALS[r.interval] ?? r.interval)}` : ""}</span>}</div>
          {r.details && <p className="whitespace-pre-wrap rounded-md bg-fg/6 p-3">{r.details}</p>}
          {r.invoice && (
            <Card className="grid gap-1 p-3">
              <p className="font-semibold">{tr("Invoice {0}", r.invoice.number)}</p>
              <p className="df-price">{formatMoney(r.invoice.total_minor, r.currency, localeFor())}{r.invoice.balance_minor > 0 && <span className="ml-2 font-sans text-xs text-muted">{tr("{0} still to pay by {1}", formatMoney(r.invoice.balance_minor, r.currency, localeFor()), day(r.invoice.due_at))}</span>}</p>
              {r.status === "awaiting_payment" && <p className="text-xs text-muted">{tr("Pay DineFlow this amount. Your plan changes once the payment is confirmed.")}</p>}
            </Card>
          )}
          {r.decision_note && <p><span className="font-semibold">{tr("DineFlow says:")}</span> {r.decision_note}</p>}
          <ol className="grid gap-2 border-l-2 border-line pl-3">
            {r.events.map((e, i) => (
              <li key={i}><p className="text-xs text-muted">{tr(EVENT[e.type] ?? e.type)} · {new Date(e.at).toLocaleString(localeFor(), { dateStyle: "medium", timeStyle: "short" })}</p>{e.body && <p className="whitespace-pre-wrap">{e.body}</p>}</li>
            ))}
          </ol>
          {(r.status === "pending" || r.status === "clarification") && (
            <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/dashboard/help/requests/${id}/reply`, { method: "POST", body: { body: reply } }); setReply(""); await done(); }, "Reply sent"); }}>
              <Field label={r.status === "clarification" ? tr("Your answer") : tr("Add a message")} required maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} />
              <Button type="submit" loading={busy} disabled={!reply.trim()}>{tr("Send")}</Button>
            </form>
          )}
          {["pending", "clarification", "awaiting_payment"].includes(r.status) && (
            <Button variant="outline" loading={busy} onClick={() => void run(async () => { await api(`/dashboard/help/requests/${id}/withdraw`, { method: "POST" }); await done(); }, "Request withdrawn")}>{tr("Withdraw request")}</Button>
          )}
        </div>
      )}
    </Sheet>
  );
}

interface Attempt { id: string; invoice_number: string; amount_minor: number; currency: string; status: "initiated" | "paid" | "failed"; provider: string; is_test: boolean; checkout_url: string | null }

/** Paying one invoice online. The result always comes from the server asking the payment provider, never from this screen. */
function PaySheet({ id, currency, onClose }: { id: string; currency: string; onClose: () => void }) {
  const [attempt, reload] = useLoad<Attempt>(`/dashboard/help/payments/${id}`);
  const { run, busy } = useAction();
  const m = (v: number) => formatMoney(v, currency, localeFor());
  const check = () => run(async () => { await api(`/dashboard/help/payments/${id}/check`, { method: "POST" }); await reload(); });
  const mock = (outcome: "paid" | "failed") => run(async () => { await api(`/dashboard/help/payments/${id}/mock`, { method: "POST", body: { outcome } }); await api(`/dashboard/help/payments/${id}/check`, { method: "POST" }); await reload(); });
  return (
    <Sheet open onClose={onClose} title={tr("Pay invoice online")} side="right">
      {!attempt ? <p className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-3 text-sm">
          <p>{tr("Invoice {0}", attempt.invoice_number)} · <span className="df-price">{m(attempt.amount_minor)}</span></p>
          {attempt.is_test && <p className="rounded-lg border border-line bg-warning/10 p-3 text-xs">{tr("This is a test payment. No real money moves, and it does not count as cash received.")}</p>}
          {attempt.status === "paid" && <Badge tone="success">{tr("Paid")}</Badge>}
          {attempt.status === "failed" && <Badge tone="danger">{tr("Payment failed")}</Badge>}
          {attempt.status === "initiated" && attempt.provider === "mock" && (
            <div className="grid grid-cols-2 gap-2">
              <Button loading={busy} onClick={() => void mock("paid")}>{tr("Pay (test)")}</Button>
              <Button variant="outline" loading={busy} onClick={() => void mock("failed")}>{tr("Fail (test)")}</Button>
            </div>
          )}
          {attempt.status === "initiated" && attempt.provider !== "mock" && (
            <>
              {attempt.checkout_url && <a className="underline" href={attempt.checkout_url} target="_blank" rel="noreferrer">{tr("Continue to the payment page")}</a>}
              <Button variant="outline" loading={busy} onClick={() => void check()}>{tr("I have paid: check now")}</Button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
