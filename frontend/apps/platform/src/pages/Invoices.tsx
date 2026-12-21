import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, Field, Select, Sheet } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, Panel, Pills, StatusTiles, StateBadge, dateText, fromMinor, money, toMinor, useAction, useCan, useLoad } from "../kit";
import type { InvoiceDetail, InvoiceRow, PaymentRow, Restaurant } from "../types";

const METHODS = [{ value: "cash", label: "Cash" }, { value: "bank", label: "Bank transfer" }, { value: "mfs", label: "Mobile money" }];
const KINDS = ["subscription", "setup", "addon", "usage", "other"] as const;
const KIND_TEXT: Record<string, string> = { subscription: "Subscription", setup: "Setup and onboarding", addon: "Additional feature", usage: "Usage", other: "Other" };

/** Invoices and the payments against them. Records are never edited: mistakes are voided or refunded with a reason. */
export function Invoices() {
  const can = useCan();
  const [tab, setTab] = useState<"invoices" | "payments">("invoices");
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const params = new URLSearchParams();
  if (status === "overdue") params.set("overdue", "1"); else if (status !== "all") params.set("status", status);
  if (query.trim()) params.set("q", query.trim());
  const [invoices, reload] = useLoad<InvoiceRow[]>(`/platform/invoices?${params}`);
  const [invoiceAll] = useLoad<InvoiceRow[]>("/platform/invoices");

  return (
    <>
      <PageHeader title={tr("Invoices and payments")} subtitle={tr("Everything DineFlow has billed restaurants and collected from them.")}
        action={<>
          <Pills label={tr("Show")} value={tab} onChange={setTab} items={[{ value: "invoices", label: tr("Invoices") }, { value: "payments", label: tr("Payments") }]} />
          {can("payments.record") && <Button onClick={() => setCreating(true)}>{tr("New invoice")}</Button>}
        </>} />
      {tab === "invoices" ? (
        <>
          <div className="mb-3 flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-72"><Field label={tr("Search invoice or restaurant")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
            <StatusTiles label={tr("Filter by status")} value={status} onChange={setStatus} items={[
              { value: "all", label: tr("All invoices"), count: (invoiceAll ?? []).length, tone: "primary", icon: "bill" },
              { value: "open", label: tr("Open"), count: (invoiceAll ?? []).filter((i) => i.status === "open" && !i.overdue).length, tone: "info", icon: "clock" },
              { value: "overdue", label: tr("Overdue"), count: (invoiceAll ?? []).filter((i) => i.overdue).length, tone: "danger", icon: "orders" },
              { value: "void", label: tr("Void"), count: (invoiceAll ?? []).filter((i) => i.status === "void").length, tone: "warning", icon: "undo" },
              { value: "paid", label: tr("Paid"), count: (invoiceAll ?? []).filter((i) => i.status === "paid").length, tone: "success", icon: "check" },
            ]} />
          </div>
          {!invoices ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : invoices.length === 0 ? <Empty icon="bill">{tr("No invoices match.")}</Empty> : (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[46rem] text-sm">
                <thead className="border-b border-line text-left text-xs text-muted"><tr>
                  <th className="px-4 py-2.5 font-medium">{tr("Invoice")}</th><th className="px-2 py-2.5 font-medium">{tr("Restaurant")}</th><th className="px-2 py-2.5 font-medium">{tr("Type")}</th>
                  <th className="px-2 py-2.5 text-right font-medium">{tr("Total")}</th><th className="px-2 py-2.5 text-right font-medium">{tr("Balance")}</th><th className="px-2 py-2.5 font-medium">{tr("Due")}</th><th className="px-4 py-2.5 font-medium">{tr("Status")}</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {invoices.map((i) => (
                    <tr key={i.id} className="cursor-pointer hover:bg-fg/4" onClick={() => setOpened(i.id)}>
                      <td className="px-4 py-2.5 font-mono text-xs">{i.number}</td>
                      <td className="px-2 py-2.5">{i.restaurant}</td>
                      <td className="px-2 py-2.5 text-muted">{tr(KIND_TEXT[i.kind] ?? i.kind)}</td>
                      <td className="df-price px-2 py-2.5 text-right">{money(i.total_minor, i.currency)}</td>
                      <td className="df-price px-2 py-2.5 text-right">{money(i.balance_minor, i.currency)}</td>
                      <td className="px-2 py-2.5 text-muted">{dateText(i.due_at)}</td>
                      <td className="px-4 py-2.5"><StateBadge status={i.overdue ? "overdue" : i.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      ) : <PaymentsTab onOpen={(invoiceId) => { setTab("invoices"); setOpened(invoiceId); }} />}
      {opened && <InvoiceSheet id={opened} onClose={() => setOpened(null)} onChanged={() => void reload()} />}
      {creating && <NewInvoice onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); void reload(); setOpened(id); }} />}
    </>
  );
}

function PaymentsTab({ onOpen }: { onOpen: (invoiceId: string) => void }) {
  const [payments] = useLoad<PaymentRow[]>("/platform/payments");
  if (!payments) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;
  if (payments.length === 0) return <Empty icon="cash">{tr("No payments recorded yet.")}</Empty>;
  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[42rem] text-sm">
        <thead className="border-b border-line text-left text-xs text-muted"><tr>
          <th className="px-4 py-2.5 font-medium">{tr("Received")}</th><th className="px-2 py-2.5 font-medium">{tr("Restaurant")}</th><th className="px-2 py-2.5 font-medium">{tr("Invoice")}</th>
          <th className="px-2 py-2.5 font-medium">{tr("Method")}</th><th className="px-2 py-2.5 text-right font-medium">{tr("Amount")}</th><th className="px-4 py-2.5 text-right font-medium">{tr("Refunded")}</th>
        </tr></thead>
        <tbody className="divide-y divide-line">
          {payments.map((p) => (
            <tr key={p.id} className="cursor-pointer hover:bg-fg/4" onClick={() => onOpen(p.invoice_id)}>
              <td className="px-4 py-2.5 text-muted">{dateText(p.received_at)}</td><td className="px-2 py-2.5">{p.restaurant}</td><td className="px-2 py-2.5 font-mono text-xs">{p.invoice}</td>
              <td className="px-2 py-2.5">{tr(METHODS.find((m) => m.value === p.method)?.label ?? p.method)}{p.reference && <span className="ml-1 text-xs text-muted">{p.reference}</span>}{p.is_test && <span className="ml-1 rounded border border-line px-1 text-xs text-warning">{tr("Test")}</span>}</td>
              <td className="df-price px-2 py-2.5 text-right">{money(p.amount_minor, p.currency)}</td>
              <td className="df-price px-4 py-2.5 text-right text-muted">{p.refunded_minor ? money(p.refunded_minor, p.currency) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** One invoice with its lines, payments and the actions that change it. Shared with the restaurant page. */
export function InvoiceSheet({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const can = useCan();
  const [data, reload] = useLoad<InvoiceDetail>(`/platform/invoices/${id}`);
  const [form, setForm] = useState({ amount: "", method: "cash", reference: "", date: "", account: "" });
  const [accounts] = useLoad<{ id: number; name: string; type: string }[]>("/platform/payment-accounts");
  const [voiding, setVoiding] = useState("");
  const [refunding, setRefunding] = useState<{ id: string; amount: string; reason: string } | null>(null);
  const { run, busy } = useAction();
  const open = true;
  const done = () => { void reload(); onChanged(); };
  const shown = open && data && data.id === id ? data : null;

  return (
    <Sheet open={open} onClose={onClose} title={shown ? shown.number : tr("Invoice")} side="center">
      {!shown ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <StateBadge status={shown.overdue ? "overdue" : shown.status} /><Badge>{tr(KIND_TEXT[shown.kind] ?? shown.kind)}</Badge>
            <Link to={`/restaurants/${shown.restaurant_id}`} className="text-primary underline">{shown.restaurant}</Link>
          </div>
          <p className="text-xs text-muted">{tr("Issued {0} · due {1}", dateText(shown.issued_at), dateText(shown.due_at))}{shown.period_start && ` · ${dateText(shown.period_start)} – ${dateText(shown.period_end)}`}</p>
          <ul className="divide-y divide-line rounded-md border border-line">
            {shown.lines.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 px-3 py-2"><span>{l.description}{l.qty > 1 && <span className="text-muted"> × {l.qty}</span>}</span><span className="df-price">{money(l.total_minor, shown.currency)}</span></li>
            ))}
            {shown.discount_minor > 0 && <li className="flex justify-between px-3 py-2 text-muted"><span>{tr("Discount")}</span><span className="df-price">−{money(shown.discount_minor, shown.currency)}</span></li>}
            <li className="flex justify-between px-3 py-2 font-semibold"><span>{tr("Total")}</span><span className="df-price">{money(shown.total_minor, shown.currency)}</span></li>
            <li className="flex justify-between px-3 py-2"><span>{tr("Paid")}</span><span className="df-price">{money(shown.paid_minor, shown.currency)}</span></li>
            <li className="flex justify-between px-3 py-2 font-semibold"><span>{tr("Balance")}</span><span className="df-price">{money(shown.balance_minor, shown.currency)}</span></li>
          </ul>
          {shown.status === "void" && <p className="rounded-md bg-fg/6 p-3 text-xs">{tr("Voided {0}: {1}", dateText(shown.voided_at), shown.void_reason ?? "")}</p>}

          <Panel title={tr("Payments")} flush>
            {shown.payments.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No payments yet.")}</p> : (
              <ul className="divide-y divide-line">
                {shown.payments.map((p) => (
                  <li key={p.id} className="grid gap-1 px-4 py-2.5">
                    <div className="flex justify-between gap-2"><span>{dateText(p.received_at)} · {tr(METHODS.find((m) => m.value === p.method)?.label ?? p.method)}{p.reference && ` · ${p.reference}`}{p.is_test && ` · ${tr("Test payment: no real money")}`}</span><span className="df-price">{money(p.amount_minor, shown.currency)}</span></div>
                    {p.refunded_minor > 0 && <p className="text-xs text-muted">{tr("Refunded {0}", money(p.refunded_minor, shown.currency))}</p>}
                    {can("payments.refund") && p.amount_minor > p.refunded_minor && (
                      refunding?.id === p.id ? (
                        <form className="grid gap-2 pt-1" onSubmit={(e) => { e.preventDefault(); const amount = toMinor(refunding.amount); if (!amount) return; void run(async () => { await api(`/platform/payments/${p.id}/refunds`, { method: "POST", body: { amount_minor: amount, reason: refunding.reason } }); setRefunding(null); done(); }, tr("Refund recorded")); }}>
                          <Field label={tr("Refund amount")} inputMode="decimal" required value={refunding.amount} onChange={(e) => setRefunding({ ...refunding, amount: e.target.value })} />
                          <Field label={tr("Reason")} required maxLength={200} value={refunding.reason} onChange={(e) => setRefunding({ ...refunding, reason: e.target.value })} />
                          <div className="flex gap-2"><Button type="submit" size="sm" loading={busy}>{tr("Refund")}</Button><Button type="button" size="sm" variant="outline" onClick={() => setRefunding(null)}>{tr("Cancel")}</Button></div>
                        </form>
                      ) : <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setRefunding({ id: p.id, amount: fromMinor(p.amount_minor - p.refunded_minor), reason: "" })}>{tr("Refund…")}</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {can("payments.record") && shown.status === "open" && (
            <form className="grid gap-3 rounded-md border border-line p-3" onSubmit={(e) => { e.preventDefault(); const amount = toMinor(form.amount); if (!amount) return;
              void run(async () => { await api(`/platform/invoices/${shown.id}/payments`, { method: "POST", body: { amount_minor: amount, method: form.method, reference: form.reference || null, received_on: form.date || null, account_id: form.account ? Number(form.account) : null } }); setForm({ amount: "", method: "cash", reference: "", date: "", account: "" }); done(); }, tr("Payment recorded")); }}>
              <p className="font-semibold">{tr("Record a payment")}</p>
              <Field label={tr("Amount ({0})", shown.currency)} inputMode="decimal" required placeholder={fromMinor(shown.balance_minor)} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              <Select label={tr("Method")} value={form.method} onChange={(v) => setForm({ ...form, method: v })} options={METHODS.map((m) => ({ value: m.value, label: tr(m.label) }))} />
              {(accounts?.length ?? 0) > 0 && <Select label={tr("Received into")} value={form.account} onChange={(v) => setForm({ ...form, account: v })} options={[{ value: "", label: tr("Choose an account") }, ...(accounts ?? []).map((a) => ({ value: String(a.id), label: a.name }))]} />}
              <Field label={tr("Reference")} maxLength={120} hint={tr("Transaction id or receipt number")} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
              <Field label={tr("Received on")} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} hint={tr("Leave empty for now")} />
              <Button type="submit" loading={busy} disabled={(accounts?.length ?? 0) > 0 && !form.account}>{tr("Record payment")}</Button>
            </form>
          )}
          {can("payments.record") && shown.status !== "void" && shown.payments.length === 0 && (
            <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/platform/invoices/${shown.id}/void`, { method: "POST", body: { reason: voiding } }); setVoiding(""); done(); }, tr("Invoice voided")); }}>
              <Field label={tr("Void this invoice")} required maxLength={200} hint={tr("Say why. Voided invoices stay on record.")} value={voiding} onChange={(e) => setVoiding(e.target.value)} />
              <Button type="submit" variant="danger" loading={busy} disabled={!voiding.trim()}>{tr("Void invoice")}</Button>
            </form>
          )}
        </div>
      )}
    </Sheet>
  );
}

function NewInvoice({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const open = true;
  const [restaurants] = useLoad<Restaurant[]>("/platform/restaurants?days=7");
  const [form, setForm] = useState({ restaurant: "", kind: "setup", description: "", qty: "1", unit: "", discount: "" });
  const { run, busy } = useAction();
  const unit = toMinor(form.unit);
  return (
    <Sheet open={open} onClose={onClose} title={tr("New invoice")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!unit) return;
        void run(async () => {
          const r = await api<{ data: { id: string } }>("/platform/invoices", { method: "POST", body: { restaurant: form.restaurant, kind: form.kind, lines: [{ description: form.description, qty: Number(form.qty), unit_minor: unit }], discount_minor: form.discount ? toMinor(form.discount) ?? 0 : 0 } });
          setForm({ restaurant: "", kind: "setup", description: "", qty: "1", unit: "", discount: "" });
          onCreated(r.data.id);
        }, tr("Invoice issued")); }}>
        <Select label={tr("Restaurant")} value={form.restaurant} onChange={(v) => setForm({ ...form, restaurant: v })} options={[{ value: "", label: tr("Choose a restaurant") }, ...(restaurants ?? []).map((r) => ({ value: r.id, label: r.name }))]} />
        <Select label={tr("Type")} value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} options={KINDS.filter((k) => k !== "subscription").map((k) => ({ value: k, label: tr(KIND_TEXT[k]!) }))} />
        <Field label={tr("Description")} required maxLength={160} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <Field label={tr("Quantity")} inputMode="numeric" required value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
        <Field label={tr("Unit price")} inputMode="decimal" required value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
        <Field label={tr("Discount")} inputMode="decimal" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.restaurant || !unit}>{tr("Issue invoice")}</Button>
      </form>
    </Sheet>
  );
}
