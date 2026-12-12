/** Back office: daily report, stock, expenses, alerts and the activity log. */
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Button, Card, Field, Icon, Select, cx, type IconName } from "@dineflow/ui";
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

export interface Stock { id: number; name: string; unit: string; quantity: number; par_level: number }
const level = (s: Stock) => (s.quantity <= s.par_level / 2 ? "low" : s.quantity < s.par_level ? "reorder" : "ok");

export function Inventory({ owner }: { owner: boolean }) {
  const [items, reload] = useLoad<Stock[]>("/dashboard/stock", 20000);
  const { run } = useAction();
  const [form, setForm] = useState({ name: "", unit: "kg", quantity: "", par: "" });
  const short = items?.filter((s) => level(s) !== "ok").length ?? 0;

  async function count(s: Stock) {
    const answer = window.prompt(`${s.name}: how much is left (${s.unit})?`, String(s.quantity));
    if (answer === null || answer.trim() === "" || Number.isNaN(Number(answer))) return;
    await run(() => api(`/dashboard/stock/${s.id}`, { method: "PATCH", body: { quantity: Number(answer) } }), "Count updated");
    await reload();
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => api("/dashboard/stock", { method: "POST", body: { name: form.name.trim(), unit: form.unit.trim(), quantity: Number(form.quantity), par_level: Number(form.par) } }), "Ingredient added");
    if (ok) { setForm({ name: "", unit: "kg", quantity: "", par: "" }); await reload(); }
  }
  async function remove(s: Stock) {
    if (!window.confirm(`Delete ${s.name} from stock?`)) return;
    await run(() => api(`/dashboard/stock/${s.id}`, { method: "DELETE" }), "Removed");
    await reload();
  }

  return (
    <section>
      <PageHeader title="Inventory and stock" subtitle={`${short} ${short === 1 ? "ingredient is" : "ingredients are"} below par level. Counts are entered by hand.`} />
      {owner && (
        <Card className="mb-4 p-4">
          <form onSubmit={(e) => void add(e)} className="grid grid-cols-2 items-end gap-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
            <Field className="col-span-2 md:col-span-1" label="Ingredient" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Field label="Unit" required maxLength={20} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
            <Field label="In stock" type="number" min={0} step="0.01" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
            <Field label="Par level" type="number" min={0} step="0.01" required value={form.par} onChange={(e) => setForm({ ...form, par: e.target.value })} />
            <Button type="submit" className="h-11">Add</Button>
          </form>
        </Card>
      )}
      {items && items.length === 0 && <Empty icon="box">Nothing tracked yet.</Empty>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items?.map((s) => {
          const l = level(s);
          return (
            <Card key={s.id} className={cx("grid gap-3 p-4", l === "low" && "border-danger")}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base">{s.name}</h2>
                <Badge tone={l === "ok" ? "success" : l === "low" ? "danger" : "warning"}>{l === "ok" ? "Healthy" : l === "low" ? "Low" : "Reorder"}</Badge>
              </div>
              <p className="df-price text-sm">{s.quantity} {s.unit} left <span className="text-muted">(par {s.par_level} {s.unit})</span></p>
              <span className="h-2 overflow-hidden rounded-full bg-high"><span className={cx("block h-full rounded-full", l === "ok" ? "bg-success" : l === "low" ? "bg-danger" : "bg-warning")} style={{ width: `${Math.min(100, s.par_level ? (s.quantity / s.par_level) * 100 : 100)}%` }} /></span>
              <div className="flex gap-2">
                <Button size="sm" variant="soft" className="flex-1" onClick={() => void count(s)}>Adjust count</Button>
                {owner && <Button size="icon" variant="ghost" className="size-8" aria-label={`Delete ${s.name}`} onClick={() => void remove(s)}><Icon name="trash" size={16} /></Button>}
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

interface Expense { id: number; description: string; category: string; amount_minor: number; spent_on: string }
const CATEGORIES = ["Ingredients", "Produce", "Utilities", "Maintenance", "Kitchen fuel", "Wages", "Other"];

export function Expenses() {
  const [rows, reload] = useLoad<Expense[]>("/dashboard/expenses");
  const { run, busy } = useAction();
  const [form, setForm] = useState({ description: "", category: CATEGORIES[0]!, amount: "", date: today() });
  const month = today().slice(0, 7);
  const thisMonth = rows?.filter((e) => e.spent_on.startsWith(month)) ?? [];
  const sum = (list: Expense[]) => list.reduce((n, e) => n + e.amount_minor, 0);
  const byCategory = CATEGORIES.map((c) => [c, sum(thisMonth.filter((e) => e.category === c))] as const).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).slice(0, 2);

  async function add(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => api("/dashboard/expenses", { method: "POST", body: { description: form.description.trim(), category: form.category, amount_minor: Math.round(Number(form.amount) * 100), spent_on: form.date } }), "Expense logged");
    if (ok) { setForm((f) => ({ ...f, description: "", amount: "" })); await reload(); }
  }
  async function remove(x: Expense) {
    if (!window.confirm(`Delete “${x.description}” (${formatMoney(x.amount_minor)})?`)) return;
    await run(() => api(`/dashboard/expenses/${x.id}`, { method: "DELETE" }), "Removed");
    await reload();
  }

  return (
    <section>
      <PageHeader title="Expenses" subtitle="Running costs, vendor bills and petty cash" />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat icon="cash" label="This month" value={formatMoney(sum(thisMonth))} />
        {byCategory.map(([c, v]) => <Stat key={c} icon="box" label={c} value={formatMoney(v)} />)}
      </div>
      <Card className="mb-4 p-4">
        <form onSubmit={(e) => void add(e)} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          <Field label="Vendor or description" required maxLength={160} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <Select label="Category" value={form.category} onChange={(category) => setForm({ ...form, category })} options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
          <Field label="Amount" type="number" min={0.01} step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          <Field label="Date" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <Button type="submit" className="h-11" loading={busy}>Log expense</Button>
        </form>
      </Card>
      {rows && rows.length === 0 ? <Empty icon="cash">No expenses logged yet.</Empty> : (
        <Card className="p-2">
          <ul className="divide-y divide-line">
            {rows?.map((x) => (
              <li key={x.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{x.description}</p>
                  <p className="text-xs text-muted">{x.category} · {x.spent_on}</p>
                </div>
                <span className="df-price">{formatMoney(x.amount_minor)}</span>
                <Button size="icon" variant="ghost" className="size-8" aria-label={`Delete ${x.description}`} onClick={() => void remove(x)}><Icon name="trash" size={16} /></Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

export function Alerts({ orders, requests, refresh }: { orders: ApiOrder[]; requests: ServiceRequest[]; refresh: () => Promise<unknown> }) {
  const go = useNavigate();
  const [stock] = useLoad<Stock[]>("/dashboard/stock", 30000);
  const { run, busy } = useAction();
  const fresh = orders.filter((o) => o.status === "New");
  const low = stock?.filter((s) => level(s) === "low") ?? [];
  const done = async (id: number) => { await run(() => api(`/dashboard/requests/${id}`, { method: "PATCH" }), "Done"); await refresh(); };
  const total = requests.length + fresh.length + low.length;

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
        {low.map((s) => (
          <Alert key={s.id} icon="box" title={`Low stock: ${s.name}`} detail={`${s.quantity} ${s.unit} left, par ${s.par_level} ${s.unit}`}
            action={<Button size="sm" variant="soft" onClick={() => go("/inventory")}>View stock</Button>} />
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
