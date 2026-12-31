import { localeFor, tr } from "@dineflow/i18n";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Button, Card, Field, Icon, Select, Sheet } from "@dineflow/ui";
import { api, session } from "../api";
import { Empty, PageHeader, Pills, fromMinor, money, toMinor, useAction, useCan, useLoad } from "../kit";
import { InvoiceSheet } from "./Invoices";
import { WebsiteInquiries } from "./WebsiteInquiries";

type TicketStatus = "open" | "in_progress" | "waiting_restaurant" | "resolved" | "closed";
type Priority = "low" | "normal" | "high" | "urgent";
interface TicketRow {
  id: string; number: string; category: string; subject: string; status: TicketStatus; priority: Priority; restaurant: string; restaurant_id: string;
  owner_name: string | null; owner_email: string | null; assigned_to: number | null; assignee: string | null; created_at: string; last_activity_at: string;
}
interface TicketMessage { id: number; side: "restaurant" | "platform"; author: string; body: string; internal: boolean; at: string; attachments: { id: number; name: string; size: number }[] }
interface TicketDetail extends TicketRow { messages: TicketMessage[] }

type ReqStatus = "pending" | "clarification" | "awaiting_payment" | "payment_confirmed" | "completed" | "rejected" | "withdrawn";
interface ReqRow { id: string; number: string; type: string; status: ReqStatus; plan: string | null; interval: string | null; restaurant: string; restaurant_id: string; approved_price_minor: number | null; created_at: string }
interface ReqDetail extends ReqRow {
  details: string | null; decision_note: string | null; decided_by: string | null; currency: string; can_process: boolean;
  owner: { name: string; email: string } | null;
  subscription: { plan: string; interval: string; price_minor: number; status: string; period_end: string } | null;
  invoice: { id: string; number: string; status: string; total_minor: number; balance_minor: number; period_start: string | null; period_end: string | null } | null;
  plans: { id: number; name: string; prices: Record<string, number> }[];
  events: { side: string; actor: string; type: string; body: string | null; at: string }[];
}

const T_STATUS: Record<TicketStatus, { label: string; tone: "primary" | "warning" | "success" | "neutral" | "accent" }> = {
  open: { label: "Open", tone: "primary" }, in_progress: { label: "In progress", tone: "accent" }, waiting_restaurant: { label: "Waiting for restaurant", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" }, closed: { label: "Closed", tone: "neutral" },
};
const PRIORITY: Record<Priority, { label: string; tone: "neutral" | "primary" | "warning" | "danger" }> = {
  low: { label: "Low", tone: "neutral" }, normal: { label: "Normal", tone: "primary" }, high: { label: "High", tone: "warning" }, urgent: { label: "Urgent", tone: "danger" },
};
const CATEGORY: Record<string, string> = { technical: "Technical issue", billing: "Billing", account: "Account", feature: "Feature request", other: "Other" };
const R_STATUS: Record<ReqStatus, { label: string; tone: "primary" | "warning" | "success" | "neutral" | "danger" | "accent" }> = {
  pending: { label: "Needs review", tone: "primary" }, clarification: { label: "Asked the restaurant", tone: "warning" }, awaiting_payment: { label: "Awaiting payment", tone: "accent" },
  payment_confirmed: { label: "Paid: ready to process", tone: "success" }, completed: { label: "Completed", tone: "success" }, rejected: { label: "Rejected", tone: "danger" }, withdrawn: { label: "Withdrawn", tone: "neutral" },
};
const TYPES: Record<string, string> = { renewal: "Renewal", upgrade: "Upgrade", downgrade: "Downgrade", custom: "Custom plan" };
const INTERVALS: Record<string, string> = { month: "Monthly", quarter: "Every 3 months", year: "Yearly" };
const EVENT: Record<string, string> = { submitted: "Request sent", reply: "Restaurant replied", clarification: "Question sent", approved: "Approved", rejected: "Rejected", payment_confirmed: "Payment confirmed", processed: "Subscription updated", withdrawn: "Withdrawn" };

const stamp = (iso: string) => new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`).toLocaleString(localeFor(), { dateStyle: "medium", timeStyle: "short" });
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

async function openFile(id: number, name: string) {
  const res = await fetch(`/api/v1/platform/support/attachments/${id}`, { headers: { Authorization: `Bearer ${session.get() ?? ""}` } });
  if (!res.ok) return;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** The Support Center: restaurants' tickets and subscription requests. The URL says which tab and which item is open. */
export function SupportCenter() {
  const can = useCan();
  const { tab: param, id } = useParams();
  const go = useNavigate();
  const tab = param === "requests" && can("requests.view") ? "requests" : !can("support.view") ? "requests" : param === "website" ? "website" : "tickets";
  return (
    <>
      <PageHeader title={tr("Support center")} subtitle={tr("Help and subscription requests from restaurants, and messages from the website.")}
        action={<Pills label={tr("Show")} value={tab} onChange={(v) => go(`/support/${v}`)} items={[...(can("support.view") ? [{ value: "tickets", label: tr("Tickets") }] : []), ...(can("requests.view") ? [{ value: "requests", label: tr("Subscription requests") }] : []), ...(can("support.view") ? [{ value: "website", label: tr("Website messages") }] : [])]} />} />
      {tab === "tickets" ? <Tickets openId={id ?? null} /> : tab === "website" ? <WebsiteInquiries openId={id ?? null} /> : <Requests openId={id ?? null} />}
    </>
  );
}

function Tickets({ openId }: { openId: string | null }) {
  const go = useNavigate();
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("");
  const [assigned, setAssigned] = useState("");
  const [query, setQuery] = useState("");
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (priority) params.set("priority", priority);
  if (assigned) params.set("assigned", assigned);
  if (query.trim()) params.set("q", query.trim());
  const [list, reload] = useLoad<TicketRow[]>(`/platform/support/tickets?${params}`, 20000);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-72"><Field label={tr("Search ticket, restaurant or owner")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <div className="w-40"><Select label={tr("Priority")} value={priority} onChange={setPriority} options={[{ value: "", label: tr("Any") }, ...(Object.keys(PRIORITY) as Priority[]).map((p) => ({ value: p, label: tr(PRIORITY[p].label) }))]} /></div>
        <Assignee value={assigned} onChange={setAssigned} />
        <Pills label={tr("Status")} value={status} onChange={setStatus} items={[{ value: "all", label: tr("All") }, ...(Object.keys(T_STATUS) as TicketStatus[]).map((s) => ({ value: s, label: tr(T_STATUS[s].label) }))]} />
      </div>
      {!list ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : list.length === 0 ? <Empty icon="orders">{tr("No tickets match.")}</Empty> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[52rem] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted"><tr>
              <th className="px-4 py-2.5 font-medium">{tr("Ticket")}</th><th className="px-2 py-2.5 font-medium">{tr("Restaurant")}</th><th className="px-2 py-2.5 font-medium">{tr("Category")}</th>
              <th className="px-2 py-2.5 font-medium">{tr("Priority")}</th><th className="px-2 py-2.5 font-medium">{tr("Assigned")}</th><th className="px-2 py-2.5 font-medium">{tr("Status")}</th><th className="px-4 py-2.5 font-medium">{tr("Last activity")}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {list.map((t) => (
                <tr key={t.id} className="cursor-pointer hover:bg-fg/4" onClick={() => go(`/support/tickets/${t.id}`)}>
                  <td className="max-w-64 px-4 py-2.5"><span className="font-mono text-xs text-muted">{t.number}</span><span className="block truncate font-medium">{t.subject}</span></td>
                  <td className="px-2 py-2.5">{t.restaurant}<span className="block text-xs text-muted">{t.owner_email}</span></td>
                  <td className="px-2 py-2.5 text-muted">{tr(CATEGORY[t.category] ?? t.category)}</td>
                  <td className="px-2 py-2.5"><Badge tone={PRIORITY[t.priority].tone}>{tr(PRIORITY[t.priority].label)}</Badge></td>
                  <td className="px-2 py-2.5 text-muted">{t.assignee ?? tr("Unassigned")}</td>
                  <td className="px-2 py-2.5"><Badge tone={T_STATUS[t.status].tone}>{tr(T_STATUS[t.status].label)}</Badge></td>
                  <td className="px-4 py-2.5 text-muted">{stamp(t.last_activity_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {openId && <TicketSheet id={openId} onClose={() => go("/support/tickets")} onChanged={() => void reload()} />}
    </>
  );
}

function Assignee({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [people] = useLoad<{ id: number; name: string }[]>("/platform/support/people");
  return <div className="w-44"><Select label={tr("Assigned to")} value={value} onChange={onChange} options={[{ value: "", label: tr("Anyone") }, { value: "me", label: tr("Me") }, { value: "none", label: tr("Unassigned") }, ...(people ?? []).map((p) => ({ value: String(p.id), label: p.name }))]} /></div>;
}

function TicketSheet({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const can = useCan();
  const [data, reload] = useLoad<TicketDetail>(`/platform/support/tickets/${id}`, 15000);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [after, setAfter] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const { run, busy } = useAction();
  const t = data && data.id === id ? data : null;
  const manage = can("support.manage");
  const patch = (change: Record<string, unknown>) => void run(async () => { await api(`/platform/support/tickets/${id}`, { method: "PATCH", body: change }); await reload(); onChanged(); }, tr("Saved"));
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const form = new FormData();
    form.set("body", body);
    if (internal) form.set("internal", "1");
    else if (after) form.set("status", after);
    files.forEach((f) => form.append("attachments[]", f));
    void run(async () => { await api(`/platform/support/tickets/${id}/messages`, { method: "POST", body: form }); setBody(""); setFiles([]); setInternal(false); setAfter(""); await reload(); onChanged(); }, internal ? tr("Note added") : tr("Reply sent"));
  };
  return (
    <Sheet open onClose={onClose} title={t ? `${t.number} · ${t.subject}` : tr("Ticket")} side="center">
      {!t ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-4 text-sm">
          <div className="grid gap-1">
            <p><Link to={`/restaurants/${t.restaurant_id}`} className="font-semibold text-primary underline">{t.restaurant}</Link> · {tr(CATEGORY[t.category] ?? t.category)}</p>
            <p className="text-muted">{t.owner_name} {t.owner_email && <a className="underline" href={`mailto:${t.owner_email}`}>{t.owner_email}</a>}</p>
            <p className="text-xs text-muted">{tr("Opened {0}", stamp(t.created_at))}</p>
          </div>
          {manage && <TicketControls t={t} onChange={patch} busy={busy} />}
          <ol className="grid gap-2.5">
            {t.messages.map((m) => (
              <li key={m.id} className={m.internal ? "rounded-md border border-dashed border-warning bg-warning/10 p-3" : m.side === "platform" ? "rounded-md border border-primary/40 bg-primary/5 p-3" : "rounded-md border border-line p-3"}>
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted"><span><span className="font-semibold text-fg">{m.author}</span>{m.internal && <Badge tone="warning" className="ml-2">{tr("Internal note")}</Badge>}</span><span>{stamp(m.at)}</span></div>
                <p className="whitespace-pre-wrap">{m.body}</p>
                {m.attachments.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{m.attachments.map((a) => <li key={a.id}><Button size="sm" variant="outline" onClick={() => void openFile(a.id, a.name)}>{a.name} · {size(a.size)}</Button></li>)}</ul>}
              </li>
            ))}
          </ol>
          {manage && t.status !== "closed" && (
            <form className="grid gap-2 rounded-md border border-line p-3" onSubmit={send}>
              <textarea required rows={4} maxLength={5000} aria-label={tr("Reply")} value={body} onChange={(e) => setBody(e.target.value)} className="rounded-md border border-line bg-surface p-3 focus:border-primary" />
              <label className="flex items-center gap-2"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />{tr("Internal note: the restaurant will not see it")}</label>
              {!internal && <Select label={tr("After sending")} value={after} onChange={setAfter} options={[{ value: "", label: tr("Keep the status") }, { value: "in_progress", label: tr("In progress") }, { value: "waiting_restaurant", label: tr("Waiting for restaurant") }, { value: "resolved", label: tr("Resolved") }]} />}
              <input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.txt" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} className="text-xs" />
              <Button type="submit" loading={busy} disabled={!body.trim()}>{internal ? tr("Add note") : tr("Send reply")}</Button>
            </form>
          )}
        </div>
      )}
    </Sheet>
  );
}

function TicketControls({ t, onChange, busy }: { t: TicketDetail; onChange: (c: Record<string, unknown>) => void; busy: boolean }) {
  const [people] = useLoad<{ id: number; name: string }[]>("/platform/support/people");
  return (
    <div className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-3" aria-busy={busy}>
      <Select label={tr("Status")} value={t.status} onChange={(v) => onChange({ status: v })} options={(Object.keys(T_STATUS) as TicketStatus[]).map((s) => ({ value: s, label: tr(T_STATUS[s].label) }))} />
      <Select label={tr("Priority")} value={t.priority} onChange={(v) => onChange({ priority: v })} options={(Object.keys(PRIORITY) as Priority[]).map((p) => ({ value: p, label: tr(PRIORITY[p].label) }))} />
      <Select label={tr("Assigned to")} value={t.assigned_to ? String(t.assigned_to) : ""} onChange={(v) => onChange({ assigned_to: v ? Number(v) : null })} options={[{ value: "", label: tr("Unassigned") }, ...(people ?? []).map((p) => ({ value: String(p.id), label: p.name }))]} />
    </div>
  );
}

function Requests({ openId }: { openId: string | null }) {
  const go = useNavigate();
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (query.trim()) params.set("q", query.trim());
  const [list, reload] = useLoad<ReqRow[]>(`/platform/support/requests?${params}`, 20000);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-72"><Field label={tr("Search request or restaurant")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <Pills label={tr("Status")} value={status} onChange={setStatus} items={[{ value: "all", label: tr("All") }, ...(Object.keys(R_STATUS) as ReqStatus[]).map((s) => ({ value: s, label: tr(R_STATUS[s].label) }))]} />
      </div>
      {!list ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : list.length === 0 ? <Empty icon="card">{tr("No requests match.")}</Empty> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted"><tr>
              <th className="px-4 py-2.5 font-medium">{tr("Request")}</th><th className="px-2 py-2.5 font-medium">{tr("Restaurant")}</th><th className="px-2 py-2.5 font-medium">{tr("Type")}</th>
              <th className="px-2 py-2.5 font-medium">{tr("Plan")}</th><th className="px-2 py-2.5 font-medium">{tr("Status")}</th><th className="px-4 py-2.5 font-medium">{tr("Sent")}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {list.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-fg/4" onClick={() => go(`/support/requests/${r.id}`)}>
                  <td className="px-4 py-2.5 font-mono text-xs">{r.number}</td><td className="px-2 py-2.5">{r.restaurant}</td><td className="px-2 py-2.5">{tr(TYPES[r.type] ?? r.type)}</td>
                  <td className="px-2 py-2.5 text-muted">{r.plan ?? "–"}{r.interval ? ` · ${tr(INTERVALS[r.interval] ?? r.interval)}` : ""}</td>
                  <td className="px-2 py-2.5"><Badge tone={R_STATUS[r.status].tone}>{tr(R_STATUS[r.status].label)}</Badge></td><td className="px-4 py-2.5 text-muted">{stamp(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {openId && <RequestSheet id={openId} onClose={() => go("/support/requests")} onChanged={() => void reload()} />}
    </>
  );
}

function RequestSheet({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const can = useCan();
  const [data, reload] = useLoad<ReqDetail>(`/platform/support/requests/${id}`, 15000);
  const [question, setQuestion] = useState("");
  const [reason, setReason] = useState("");
  const [f, setF] = useState({ plan: "", interval: "", price: "", credit: "", note: "" });
  const [invoice, setInvoice] = useState(false);
  const { run, busy } = useAction();
  const r = data && data.id === id ? data : null;
  const manage = can("requests.manage");
  const done = async () => { await reload(); onChanged(); };
  const post = (action: string, body: Record<string, unknown>, ok: string) => void run(async () => { await api(`/platform/support/requests/${id}/${action}`, { method: "POST", body }); await done(); }, ok);
  const open = r && (r.status === "pending" || r.status === "clarification");
  const plan = r?.plans.find((p) => String(p.id) === (f.plan || String(r.plans.find((x) => x.name === r.plan)?.id ?? "")));
  const interval = f.interval || r?.interval || "month";

  return (
    <Sheet open onClose={onClose} title={r ? `${r.number} · ${tr(TYPES[r.type] ?? r.type)}` : tr("Request")} side="center">
      {!r ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-4 text-sm">
          <div className="grid gap-1">
            <p><Link to={`/restaurants/${r.restaurant_id}`} className="font-semibold text-primary underline">{r.restaurant}</Link> <Badge tone={R_STATUS[r.status].tone}>{tr(R_STATUS[r.status].label)}</Badge></p>
            {r.owner && <p className="text-muted">{r.owner.name} <a className="underline" href={`mailto:${r.owner.email}`}>{r.owner.email}</a></p>}
            <p>{r.subscription ? tr("Now: {0}, {1}, {2}", r.subscription.plan, tr(INTERVALS[r.subscription.interval] ?? r.subscription.interval), money(r.subscription.price_minor, r.currency)) : tr("No active subscription")}</p>
            <p>{tr("Asking for: {0}", `${r.plan ?? tr("a custom plan")}${r.interval ? ` · ${tr(INTERVALS[r.interval] ?? r.interval)}` : ""}`)}</p>
          </div>
          {r.details && <p className="whitespace-pre-wrap rounded-md bg-fg/6 p-3">{r.details}</p>}

          {r.invoice && (
            <Card className="grid gap-1 p-3">
              <p className="font-semibold">{tr("Invoice {0}", r.invoice.number)} · {money(r.invoice.total_minor, r.currency)}</p>
              <p className="text-muted">{r.invoice.balance_minor > 0 ? tr("{0} still unpaid", money(r.invoice.balance_minor, r.currency)) : r.invoice.status === "void" ? tr("Void") : tr("Paid in full")}</p>
              {can("payments.view") && <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setInvoice(true)}>{r.invoice.balance_minor > 0 ? tr("Open invoice and record payment") : tr("Open invoice")}</Button>}
            </Card>
          )}

          <ol className="grid gap-2 border-l-2 border-line pl-3">
            {r.events.map((e, i) => <li key={i}><p className="text-xs text-muted">{tr(EVENT[e.type] ?? e.type)} · {e.actor} · {stamp(e.at)}</p>{e.body && <p className="whitespace-pre-wrap">{e.body}</p>}</li>)}
          </ol>

          {manage && open && (
            <>
              <form className="grid gap-2 rounded-md border border-line p-3" onSubmit={(e) => { e.preventDefault(); post("clarify", { message: question }, tr("Question sent")); setQuestion(""); }}>
                <Field label={tr("Ask the restaurant a question")} minLength={3} maxLength={1000} value={question} onChange={(e) => setQuestion(e.target.value)} />
                <Button type="submit" variant="outline" size="sm" className="justify-self-start" loading={busy} disabled={question.trim().length < 3}>{tr("Send question")}</Button>
              </form>
              <form className="grid gap-2 rounded-md border border-line p-3" onSubmit={(e) => {
                e.preventDefault();
                const price = f.price ? toMinor(f.price) : null;
                const credit = f.credit ? toMinor(f.credit) : 0;
                post("approve", { plan_id: plan?.id ?? null, interval, price_minor: price, credit_minor: credit ?? 0, note: f.note || null }, tr("Approved. The invoice is issued."));
              }}>
                <p className="font-semibold">{tr("Approve")}</p>
                <p className="text-xs text-muted">{tr("This issues an invoice. The restaurant's plan changes only after the invoice is paid and you press Process.")}</p>
                <Select label={tr("Plan")} value={plan ? String(plan.id) : ""} onChange={(v) => setF({ ...f, plan: v })} options={[{ value: "", label: tr("Choose a plan") }, ...r.plans.map((p) => ({ value: String(p.id), label: p.name }))]} />
                <Select label={tr("Billing period")} value={interval} onChange={(v) => setF({ ...f, interval: v })} options={Object.keys(INTERVALS).map((i) => ({ value: i, label: tr(INTERVALS[i]!) }))} />
                <Field label={tr("Price per period ({0})", r.currency)} inputMode="decimal" placeholder={plan?.prices[interval] !== undefined ? fromMinor(plan.prices[interval]) : tr("Required: this plan has no price")} hint={r.type === "renewal" ? tr("Leave empty to keep what they pay now.") : tr("Leave empty for the plan's list price.")} value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
                <Field label={tr("Credit for unused time ({0})", r.currency)} inputMode="decimal" hint={tr("Taken off the invoice. Plan changes start a new period today with no automatic credit.")} value={f.credit} onChange={(e) => setF({ ...f, credit: e.target.value })} />
                <Field label={tr("Note for the restaurant")} maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
                <Button type="submit" loading={busy} disabled={!plan}>{tr("Approve and issue invoice")}</Button>
              </form>
            </>
          )}
          {manage && ["pending", "clarification", "awaiting_payment"].includes(r.status) && (
            <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); post("reject", { reason }, tr("Request rejected")); setReason(""); }}>
              <Field label={tr("Reject this request")} minLength={3} maxLength={300} hint={tr("The restaurant sees the reason. An unpaid invoice for it is voided.")} value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button type="submit" variant="danger" loading={busy} disabled={reason.trim().length < 3}>{tr("Reject request")}</Button>
            </form>
          )}
          {manage && r.status === "awaiting_payment" && <p className="rounded-md bg-fg/6 p-3">{tr("Waiting for payment. Record it on the invoice and this request moves on by itself.")}</p>}
          {manage && r.can_process && (
            <div className="grid gap-2 rounded-md border border-success p-3">
              <p className="font-semibold">{tr("Payment confirmed")}</p>
              <p className="text-muted">{tr("Processing changes the restaurant's subscription to the approved plan and starts the paid period.")}</p>
              <Button loading={busy} onClick={() => post("process", {}, tr("Subscription updated"))}>{tr("Process the change")}</Button>
            </div>
          )}
          {invoice && r.invoice && <InvoiceSheet id={r.invoice.id} onClose={() => setInvoice(false)} onChanged={() => void done()} />}
        </div>
      )}
    </Sheet>
  );
}

interface Note { id: number; kind: string; title: string; link: string | null; read: boolean; at: string }

/** The bell in the header: new tickets, replies and requests, limited to what this person's role may see. */
export function Bell() {
  const go = useNavigate();
  const [open, setOpen] = useState(false);
  const [state, reload] = useLoad<Note[]>("/platform/notifications", 30000);
  const { run, busy } = useAction();
  const unread = (state ?? []).filter((n) => !n.read).length;
  return (
    <>
      <button type="button" onClick={() => { setOpen(true); void reload(); }} aria-label={unread ? tr("Notifications, {0} new", unread) : tr("Notifications")}
        className="relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface">
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-primary px-1 font-mono text-[0.65rem] text-primary-fg">{unread > 99 ? "99+" : unread}</span>}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={tr("Notifications")} side="center">
        <div className="grid gap-3 text-sm">
          {unread > 0 && <Button size="sm" variant="outline" className="justify-self-start" loading={busy} onClick={() => void run(async () => { await api("/platform/notifications/read", { method: "POST" }); await reload(); })}>{tr("Mark all as read")}</Button>}
          {!state || state.length === 0 ? <p className="text-muted">{tr("Nothing new.")}</p> : (
            <ul className="divide-y divide-line">
              {state.map((n) => (
                <li key={n.id}><button type="button" className="grid w-full cursor-pointer gap-0.5 py-2.5 text-left hover:bg-fg/4" onClick={() => { setOpen(false); if (n.link) go(n.link); }}>
                  <span className={n.read ? "" : "font-semibold"}>{n.title}</span><span className="text-xs text-muted">{stamp(n.at)}</span>
                </button></li>
              ))}
            </ul>
          )}
        </div>
      </Sheet>
    </>
  );
}
