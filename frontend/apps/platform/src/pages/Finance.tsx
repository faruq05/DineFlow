import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Badge, Button, Card, Field, Select, Sheet } from "@dineflow/ui";
import { api, session } from "../api";
import { Empty, PageHeader, Panel, Pills, Stat, Stats, dateText, money, toMinor, useAction, useCan, useLoad } from "../kit";
import type { Account, Category, Expense, Income, Interval, Recurring, Revenue } from "../types";

const monthStart = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; };
const today = () => new Date().toISOString().slice(0, 10);
const INTERVAL_TEXT: Record<Interval, string> = { month: "Monthly", quarter: "Quarterly", year: "Yearly" };

/** Revenue, expenses, recurring costs and categories for DineFlow's own books. */
export function Finance() {
  const [tab, setTab] = useState<"revenue" | "expenses" | "recurring" | "categories">("revenue");
  return (
    <>
      <PageHeader title={tr("Revenue and expenses")} subtitle={tr("DineFlow's own income and costs. Restaurant sales are never counted here.")}
        action={<Pills label={tr("Show")} value={tab} onChange={setTab} items={[{ value: "revenue", label: tr("Revenue") }, { value: "expenses", label: tr("Expenses") }, { value: "recurring", label: tr("Recurring") }, { value: "categories", label: tr("Categories") }]} />} />
      {tab === "revenue" && <RevenueTab />}
      {tab === "expenses" && <ExpensesTab />}
      {tab === "recurring" && <RecurringTab />}
      {tab === "categories" && <CategoriesTab />}
    </>
  );
}

function DateRange({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-40"><Field label={tr("From")} type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
      <div className="w-40"><Field label={tr("To")} type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
    </div>
  );
}

function RevenueTab() {
  const can = useCan();
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [rev, reload] = useLoad<Revenue>(`/platform/finance/revenue?from=${from}&to=${to}`);
  const [incomes, reloadIncomes] = useLoad<Income[]>(`/platform/finance/incomes?from=${from}&to=${to}`);
  const [adding, setAdding] = useState(false);
  const { run, busy } = useAction();
  const cur = rev?.currency ?? "BDT";
  const refresh = () => { void reload(); void reloadIncomes(); };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
        {can("finance.manage") && <Button onClick={() => setAdding(true)}>{tr("Record other income")}</Button>}
      </div>
      {!rev ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <>
          <Stats>
            <Stat icon="bill" label={tr("Invoiced")} value={money(rev.totals.invoiced_minor, cur)} hint={tr("Billed on invoices issued in this period")} />
            <Stat icon="check" tone="success" label={tr("Collected")} value={money(rev.totals.collected_minor, cur)} hint={tr("Cash received, less refunds")} />
            <Stat icon="coin" tone="secondary" label={tr("Other income")} value={money(rev.totals.other_income_minor, cur)} hint={tr("Not invoiced")} />
          </Stats>
          <Card className="mb-4 overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="border-b border-line text-left text-xs text-muted"><tr><th className="px-4 py-2.5 font-medium">{tr("Category")}</th><th className="px-2 py-2.5 text-right font-medium">{tr("Revenue")}</th><th className="px-4 py-2.5 text-right font-medium">{tr("Collected")}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {rev.categories.map((c) => (
                  <tr key={c.category_id}><td className="px-4 py-2.5">{c.category}</td><td className="df-price px-2 py-2.5 text-right">{money(c.earned_minor, cur)}</td><td className="df-price px-4 py-2.5 text-right">{money(c.collected_minor, cur)}</td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
      <Panel title={tr("Other income entries")} flush>
        {!incomes ? <p className="p-4 text-sm text-muted">{tr("Loading…")}</p> : incomes.length === 0 ? <p className="p-4 text-sm text-muted">{tr("None in this period.")}</p> : (
          <ul className="divide-y divide-line">
            {incomes.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="min-w-0"><span className="block">{i.description} {i.status === "void" && <Badge>{tr("Void")}</Badge>}</span><span className="text-xs text-muted">{i.category} · {i.account} · {dateText(i.received_on)}</span></span>
                <span className="flex items-center gap-3"><span className="df-price">{money(i.amount_minor, cur)}</span>
                  {i.status === "posted" && can("finance.manage") && <Button size="sm" variant="outline" loading={busy} onClick={() => { const reason = window.prompt(tr("Why is this being voided?")); if (reason) void run(async () => { await api(`/platform/finance/incomes/${i.id}/void`, { method: "POST", body: { reason } }); refresh(); }, tr("Income voided")); }}>{tr("Void")}</Button>}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {adding && <IncomeSheet onClose={() => setAdding(false)} onDone={() => { setAdding(false); refresh(); }} />}
    </>
  );
}

function IncomeSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [cats] = useLoad<Category[]>("/platform/finance/categories?type=revenue");
  const [accounts] = useLoad<Account[]>("/platform/finance/accounts");
  const [form, setForm] = useState({ category: "", account: "", description: "", amount: "", date: today() });
  const { run, busy } = useAction();
  const amount = toMinor(form.amount);
  const usable = (cats ?? []).filter((c) => c.active && c.name !== "Subscriptions");
  return (
    <Sheet open onClose={onClose} title={tr("Record other income")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!amount) return; void run(async () => {
        await api("/platform/finance/incomes", { method: "POST", body: { category_id: Number(form.category), account_id: Number(form.account), description: form.description, amount_minor: amount, received_on: form.date } });
        onDone();
      }, tr("Income recorded")); }}>
        <p className="text-xs text-muted">{tr("For money that is not on an invoice. Subscription revenue comes from invoices, so it is never typed in twice.")}</p>
        <Select label={tr("Category")} value={form.category} onChange={(v) => setForm({ ...form, category: v })} options={[{ value: "", label: tr("Choose a category") }, ...usable.map((c) => ({ value: String(c.id), label: c.name }))]} />
        <Select label={tr("Received into")} value={form.account} onChange={(v) => setForm({ ...form, account: v })} options={[{ value: "", label: tr("Choose an account") }, ...(accounts ?? []).filter((a) => a.active).map((a) => ({ value: String(a.id), label: a.name }))]} />
        <Field label={tr("Description")} required maxLength={160} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <Field label={tr("Amount")} inputMode="decimal" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <Field label={tr("Received on")} type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!amount || !form.category || !form.account}>{tr("Record income")}</Button>
      </form>
    </Sheet>
  );
}

function ExpensesTab() {
  const can = useCan();
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const params = new URLSearchParams({ from, to });
  if (status !== "all") params.set("status", status);
  if (query.trim()) params.set("q", query.trim());
  const [rows, reload] = useLoad<Expense[]>(`/platform/finance/expenses?${params}`);
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<Expense | null>(null);
  const { run, busy } = useAction();
  const live = (rows ?? []).filter((e) => e.status !== "void");
  const sum = (list: Expense[]) => list.reduce((s, e) => s + e.amount_minor, 0);
  const cur = rows?.[0]?.currency ?? "BDT";
  const manage = can("finance.manage");

  const open = async (e: Expense) => {
    const res = await fetch(`/api/v1/platform/finance/expenses/${e.id}/attachment`, { headers: { Authorization: `Bearer ${session.get() ?? ""}` } });
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob());
    window.open(url, "_blank", "noopener");
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
          <div className="w-56"><Field label={tr("Search")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <Pills label={tr("Status")} value={status} onChange={setStatus} items={[{ value: "all", label: tr("All") }, { value: "unpaid", label: tr("Unpaid") }, { value: "paid", label: tr("Paid") }, { value: "void", label: tr("Void") }]} />
        </div>
        {manage && <Button onClick={() => setAdding(true)}>{tr("Record expense")}</Button>}
      </div>
      <Stats>
        <Stat icon="cash" tone="danger" label={tr("Incurred")} value={money(sum(live), cur)} hint={tr("Costs that arose in this period")} />
        <Stat icon="check" tone="success" label={tr("Paid")} value={money(sum(live.filter((e) => e.status === "paid")), cur)} hint={tr("Cash already paid out")} />
        <Stat icon="clock" tone="accent" label={tr("Unpaid")} value={money(sum(live.filter((e) => e.status === "unpaid")), cur)} hint={tr("Still to pay")} />
      </Stats>
      {!rows ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : rows.length === 0 ? <Empty icon="cash">{tr("No expenses match.")}</Empty> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted"><tr>
              <th className="px-4 py-2.5 font-medium">{tr("Date")}</th><th className="px-2 py-2.5 font-medium">{tr("Description")}</th><th className="px-2 py-2.5 font-medium">{tr("Category")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Amount")}</th><th className="px-2 py-2.5 font-medium">{tr("Status")}</th><th className="px-4 py-2.5" />
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((e) => (
                <tr key={e.id} className={e.status === "void" ? "opacity-50" : undefined}>
                  <td className="px-4 py-2.5 text-muted">{dateText(e.incurred_on)}</td>
                  <td className="px-2 py-2.5"><span className="block">{e.description}</span><span className="text-xs text-muted">{[e.vendor, e.recurring ? tr("Recurring") : null, e.account && `${tr("Paid from")} ${e.account}`].filter(Boolean).join(" · ")}</span></td>
                  <td className="px-2 py-2.5 text-muted">{e.category}{e.kind === "direct" && <Badge className="ml-1">{tr("Direct cost")}</Badge>}</td>
                  <td className="df-price px-2 py-2.5 text-right">{money(e.amount_minor, e.currency)}</td>
                  <td className="px-2 py-2.5"><Badge tone={e.status === "paid" ? "success" : e.status === "unpaid" ? "warning" : "neutral"}>{e.status === "paid" ? tr("Paid") : e.status === "unpaid" ? tr("Unpaid") : tr("Void")}</Badge></td>
                  <td className="px-4 py-2.5"><div className="flex justify-end gap-2">
                    {e.has_attachment && <Button size="sm" variant="outline" onClick={() => void open(e)}>{tr("Attachment")}</Button>}
                    {manage && e.status === "unpaid" && <Button size="sm" onClick={() => setPaying(e)}>{tr("Mark paid")}</Button>}
                    {manage && e.status !== "void" && <Button size="sm" variant="outline" loading={busy} onClick={() => { const reason = window.prompt(tr("Why is this being voided?")); if (reason) void run(async () => { await api(`/platform/finance/expenses/${e.id}/void`, { method: "POST", body: { reason } }); await reload(); }, tr("Expense voided")); }}>{tr("Void")}</Button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {adding && <ExpenseSheet onClose={() => setAdding(false)} onDone={() => { setAdding(false); void reload(); }} />}
      {paying && <PaySheet expense={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); void reload(); }} />}
    </>
  );
}

function ExpenseSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [cats] = useLoad<Category[]>("/platform/finance/categories?type=expense");
  const [accounts] = useLoad<Account[]>("/platform/finance/accounts");
  const [form, setForm] = useState({ category: "", description: "", vendor: "", amount: "", date: today(), paid: false, account: "", reference: "" });
  const [file, setFile] = useState<File | null>(null);
  const { run, busy } = useAction();
  const amount = toMinor(form.amount);
  return (
    <Sheet open onClose={onClose} title={tr("Record expense")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!amount) return; void run(async () => {
        const body = new FormData();
        body.set("category_id", form.category); body.set("description", form.description); body.set("amount_minor", String(amount)); body.set("incurred_on", form.date);
        if (form.vendor) body.set("vendor", form.vendor);
        if (form.reference) body.set("reference", form.reference);
        if (form.paid) { body.set("status", "paid"); body.set("account_id", form.account); }
        if (file) body.set("attachment", file);
        await api("/platform/finance/expenses", { method: "POST", body });
        onDone();
      }, tr("Expense recorded")); }}>
        <Select label={tr("Category")} value={form.category} onChange={(v) => setForm({ ...form, category: v })} options={[{ value: "", label: tr("Choose a category") }, ...(cats ?? []).filter((c) => c.active).map((c) => ({ value: String(c.id), label: c.name }))]} />
        <Field label={tr("Description")} required maxLength={160} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <Field label={tr("Vendor")} maxLength={120} value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
        <Field label={tr("Amount")} inputMode="decimal" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <Field label={tr("Incurred on")} type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} hint={tr("When the cost arose, even if it is paid later")} />
        <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.checked })} />{tr("Already paid")}</label>
        {form.paid && <Select label={tr("Paid from")} value={form.account} onChange={(v) => setForm({ ...form, account: v })} options={[{ value: "", label: tr("Choose an account") }, ...(accounts ?? []).filter((a) => a.active).map((a) => ({ value: String(a.id), label: a.name }))]} />}
        <Field label={tr("Reference")} maxLength={120} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
        <label className="grid gap-1 text-sm font-medium">{tr("Attachment")}
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm font-normal" />
          <span className="text-xs font-normal text-muted">{tr("Receipt or invoice: PDF or image, up to 5 MB. Kept private.")}</span>
        </label>
        <Button type="submit" size="lg" loading={busy} disabled={!amount || !form.category || (form.paid && !form.account)}>{tr("Save expense")}</Button>
      </form>
    </Sheet>
  );
}

function PaySheet({ expense, onClose, onDone }: { expense: Expense; onClose: () => void; onDone: () => void }) {
  const [accounts] = useLoad<Account[]>("/platform/finance/accounts");
  const [form, setForm] = useState({ account: "", date: today(), reference: "" });
  const { run, busy } = useAction();
  return (
    <Sheet open onClose={onClose} title={tr("Mark as paid")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api(`/platform/finance/expenses/${expense.id}/pay`, { method: "POST", body: { account_id: Number(form.account), paid_on: form.date, reference: form.reference || null } });
        onDone();
      }, tr("Marked as paid")); }}>
        <p className="text-sm">{expense.description} · <span className="df-price">{money(expense.amount_minor, expense.currency)}</span></p>
        <Select label={tr("Paid from")} value={form.account} onChange={(v) => setForm({ ...form, account: v })} options={[{ value: "", label: tr("Choose an account") }, ...(accounts ?? []).filter((a) => a.active).map((a) => ({ value: String(a.id), label: `${a.name} (${money(a.balance_minor, a.currency)})` }))]} />
        <Field label={tr("Paid on")} type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <Field label={tr("Reference")} maxLength={120} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.account}>{tr("Mark paid")}</Button>
      </form>
    </Sheet>
  );
}

function RecurringTab() {
  const can = useCan();
  const [rows, reload] = useLoad<Recurring[]>("/platform/finance/recurring");
  const [adding, setAdding] = useState(false);
  const { run, busy } = useAction();
  return (
    <>
      <div className="mb-3 flex justify-end">{can("finance.manage") && <Button onClick={() => setAdding(true)}>{tr("New recurring expense")}</Button>}</div>
      <p className="mb-3 text-xs text-muted">{tr("Each due date creates one unpaid expense automatically. Mark it paid when the money goes out.")}</p>
      {!rows ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : rows.length === 0 ? <Empty icon="clock">{tr("No recurring expenses yet.")}</Empty> : (
        <Card><ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <span className="min-w-0"><span className="block font-medium">{r.description}</span><span className="text-xs text-muted">{r.category}{r.vendor ? ` · ${r.vendor}` : ""} · {tr(INTERVAL_TEXT[r.interval])} · {tr("next {0}", dateText(r.next_due_on))}</span></span>
              <span className="flex items-center gap-3"><span className="df-price">{money(r.amount_minor, "BDT")}</span>{!r.active && <Badge>{tr("Stopped")}</Badge>}
                {can("finance.manage") && <Button size="sm" variant="outline" loading={busy} onClick={() => void run(async () => { await api(`/platform/finance/recurring/${r.id}`, { method: "PATCH", body: { is_active: !r.active } }); await reload(); })}>{r.active ? tr("Stop") : tr("Resume")}</Button>}</span>
            </li>
          ))}
        </ul></Card>
      )}
      {adding && <RecurringSheet onClose={() => setAdding(false)} onDone={() => { setAdding(false); void reload(); }} />}
    </>
  );
}

function RecurringSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [cats] = useLoad<Category[]>("/platform/finance/categories?type=expense");
  const [form, setForm] = useState({ category: "", description: "", vendor: "", amount: "", interval: "month", next: today() });
  const { run, busy } = useAction();
  const amount = toMinor(form.amount);
  return (
    <Sheet open onClose={onClose} title={tr("New recurring expense")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!amount) return; void run(async () => {
        await api("/platform/finance/recurring", { method: "POST", body: { category_id: Number(form.category), description: form.description, vendor: form.vendor || null, amount_minor: amount, interval: form.interval, next_due_on: form.next } });
        onDone();
      }, tr("Recurring expense added")); }}>
        <Select label={tr("Category")} value={form.category} onChange={(v) => setForm({ ...form, category: v })} options={[{ value: "", label: tr("Choose a category") }, ...(cats ?? []).filter((c) => c.active).map((c) => ({ value: String(c.id), label: c.name }))]} />
        <Field label={tr("Description")} required maxLength={160} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <Field label={tr("Vendor")} maxLength={120} value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
        <Field label={tr("Amount")} inputMode="decimal" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <Select label={tr("Repeats")} value={form.interval} onChange={(v) => setForm({ ...form, interval: v })} options={(Object.keys(INTERVAL_TEXT) as Interval[]).map((k) => ({ value: k, label: tr(INTERVAL_TEXT[k]) }))} />
        <Field label={tr("First due date")} type="date" required value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!amount || !form.category}>{tr("Save")}</Button>
      </form>
    </Sheet>
  );
}

function CategoriesTab() {
  const can = useCan();
  const [cats, reload] = useLoad<Category[]>("/platform/finance/categories");
  const [form, setForm] = useState({ type: "expense", kind: "operating", name: "" });
  const { run, busy } = useAction();
  const group = (type: Category["type"]) => (cats ?? []).filter((c) => c.type === type);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(["revenue", "expense"] as const).map((type) => (
        <Panel key={type} title={type === "revenue" ? tr("Revenue categories") : tr("Expense categories")} flush>
          <ul className="divide-y divide-line">
            {group(type).map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span>{c.name} {c.kind === "direct" && <Badge className="ml-1">{tr("Direct cost")}</Badge>}{!c.active && <Badge className="ml-1">{tr("Off")}</Badge>}</span>
                {can("finance.manage") && !(c.built_in && c.name === "Subscriptions") && <Button size="sm" variant="outline" loading={busy} onClick={() => void run(async () => { await api(`/platform/finance/categories/${c.id}`, { method: "PATCH", body: { is_active: !c.active } }); await reload(); })}>{c.active ? tr("Switch off") : tr("Switch on")}</Button>}
              </li>
            ))}
          </ul>
        </Panel>
      ))}
      {can("finance.manage") && (
        <form className="grid content-start gap-3 rounded-md border border-line p-4 lg:col-span-2 lg:grid-cols-4 lg:items-end" onSubmit={(e) => { e.preventDefault(); void run(async () => {
          await api("/platform/finance/categories", { method: "POST", body: { type: form.type, kind: form.type === "expense" ? form.kind : null, name: form.name } });
          setForm({ ...form, name: "" }); await reload();
        }, tr("Category added")); }}>
          <Select label={tr("Type")} value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={[{ value: "revenue", label: tr("Revenue") }, { value: "expense", label: tr("Expense") }]} />
          {form.type === "expense" ? <Select label={tr("Kind")} value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} options={[{ value: "direct", label: tr("Direct service cost") }, { value: "operating", label: tr("Operating expense") }]} /> : <span />}
          <Field label={tr("Name")} required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Button type="submit" loading={busy} disabled={!form.name.trim()}>{tr("Add category")}</Button>
        </form>
      )}
    </div>
  );
}
