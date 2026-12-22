import { tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, Field, Select, Sheet } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, Panel, StatusTiles, StateBadge, dateText, fromMinor, money, toMinor, useAction, useCan, useLoad } from "../kit";
import { InvoiceSheet } from "./Invoices";
import type { Interval, PlanCatalog, PlanRow, Restaurant, RestaurantBilling, SubscriptionRow } from "../types";

const INTERVAL_TEXT: Record<Interval, string> = { month: "Monthly", quarter: "Quarterly", year: "Yearly" };
const EVENT_TEXT: Record<string, string> = {
  created: "Subscription started", renewed: "Renewed", upgraded: "Upgraded", downgraded: "Downgraded", changed: "Changed", past_due: "Became past due",
  recovered: "Paid up", canceled: "Canceled", cancel_scheduled: "Set to end at period end", cancel_undone: "Cancellation undone",
};

/** Every restaurant subscription, with status, price and when it renews. */
export function Subscriptions() {
  const can = useCan();
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const [assigning, setAssigning] = useState(false);
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (query.trim()) params.set("q", query.trim());
  const [rows, reload] = useLoad<SubscriptionRow[]>(`/platform/subscriptions?${params}`);
  // Unfiltered list, only for the tile counts.
  const [everything] = useLoad<SubscriptionRow[]>("/platform/subscriptions");
  const count = (s: string) => (everything ?? []).filter((r) => s === "all" || r.status === s).length;

  return (
    <>
      <PageHeader title={tr("Subscriptions")} subtitle={tr("Which plan each restaurant is on, what it pays and when it renews.")}
        action={can("plans.manage") && <Button onClick={() => setAssigning(true)}>{tr("Assign a plan")}</Button>} />
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-72"><Field label={tr("Search by restaurant")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      </div>
      <div className="mb-4">
        <StatusTiles label={tr("Filter by status")} value={status} onChange={setStatus} items={[
          { value: "all", label: tr("All subscriptions"), count: count("all"), tone: "primary", icon: "card" },
          { value: "active", label: tr("Active"), count: count("active"), tone: "success", icon: "check" },
          { value: "past_due", label: tr("Past due"), count: count("past_due"), tone: "warning", icon: "clock" },
          { value: "canceled", label: tr("Canceled"), count: count("canceled"), tone: "danger", icon: "close" },
        ]} />
      </div>
      {!rows ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : rows.length === 0 ? <Empty icon="card">{tr("No subscriptions match.")}</Empty> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted"><tr>
              <th className="px-4 py-2.5 font-medium">{tr("Restaurant")}</th><th className="px-2 py-2.5 font-medium">{tr("Plan")}</th><th className="px-2 py-2.5 text-right font-medium">{tr("Price")}</th>
              <th className="px-2 py-2.5 text-right font-medium">{tr("Per month")}</th><th className="px-2 py-2.5 font-medium">{tr("Renews")}</th><th className="px-4 py-2.5 font-medium">{tr("Status")}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {rows.map((s) => (
                <tr key={s.id} className="hover:bg-fg/4">
                  <td className="px-4 py-2.5"><Link to={`/restaurants/${s.restaurant_id}`} className="font-medium text-primary underline">{s.restaurant}</Link></td>
                  <td className="px-2 py-2.5">{s.plan} <span className="text-xs text-muted">{tr(INTERVAL_TEXT[s.interval])}</span></td>
                  <td className="df-price px-2 py-2.5 text-right">{money(s.price_minor, s.currency)}</td>
                  <td className="df-price px-2 py-2.5 text-right text-muted">{money(s.monthly_minor, s.currency)}</td>
                  <td className="px-2 py-2.5 text-muted">{dateText(s.period_end)}{s.cancel_at_period_end && <Badge tone="warning" className="ml-2">{tr("Ending")}</Badge>}</td>
                  <td className="px-4 py-2.5"><StateBadge status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {assigning && <AssignSheet onClose={() => setAssigning(false)} onDone={() => { setAssigning(false); void reload(); }} />}
    </>
  );
}

function usePlans() {
  const [plans, setPlans] = useState<PlanRow[] | null>(null);
  const [catalog, setCatalog] = useState<PlanCatalog | null>(null);
  useEffect(() => { void api<{ data: PlanRow[]; catalog: PlanCatalog }>("/platform/plans").then((r) => { setPlans(r.data.filter((p) => p.is_active)); setCatalog(r.catalog); }, () => {}); }, []);
  return { plans, catalog };
}

/** Put a restaurant on a plan. With `restaurant` fixed it is opened from that restaurant's page. */
export function AssignSheet({ restaurant, onClose, onDone }: { restaurant?: { id: string; name: string }; onClose: () => void; onDone: () => void }) {
  const { plans, catalog } = usePlans();
  const [form, setForm] = useState({ restaurant: restaurant?.id ?? "", plan_id: "", interval: "month", discount: "", custom: "" });
  const { run, busy } = useAction();
  const plan = plans?.find((p) => String(p.id) === form.plan_id);
  const list = plan?.prices[form.interval as Interval];
  const discount = Math.min(100, Math.max(0, Math.floor(Number(form.discount) || 0)));
  const custom = form.custom ? toMinor(form.custom) : null;
  const price = custom ?? (list ? Math.round((list * (100 - discount)) / 100) : null);

  return (
    <Sheet open onClose={onClose} title={tr("Assign a plan")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api("/platform/subscriptions", { method: "POST", body: { restaurant: form.restaurant, plan_id: Number(form.plan_id), interval: form.interval, discount_percent: discount, custom_price_minor: custom } });
        onDone();
      }, tr("Subscription started. The first invoice was issued.")); }}>
        {restaurant ? <p className="text-sm font-medium">{restaurant.name}</p> : <RestaurantSelect value={form.restaurant} onChange={(v) => setForm({ ...form, restaurant: v })} />}
        <Select label={tr("Plan")} value={form.plan_id} onChange={(v) => setForm({ ...form, plan_id: v })} options={[{ value: "", label: tr("Choose a plan") }, ...(plans ?? []).map((p) => ({ value: String(p.id), label: p.name }))]} />
        <Select label={tr("Billing period")} value={form.interval} onChange={(v) => setForm({ ...form, interval: v })} options={(catalog?.intervals ?? ["month"]).map((i) => ({ value: i, label: tr(INTERVAL_TEXT[i]) }))} />
        <Field label={tr("Discount (%)")} inputMode="numeric" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} />
        <Field label={tr("Custom price per period")} inputMode="decimal" hint={tr("Overrides the plan price and discount")} value={form.custom} onChange={(e) => setForm({ ...form, custom: e.target.value })} />
        <p className="text-sm">{price ? tr("Each period is charged {0}", money(price, catalog?.currency ?? "BDT")) : list === undefined && form.plan_id ? tr("This plan has no price for that period.") : ""}</p>
        <Button type="submit" size="lg" loading={busy} disabled={!form.restaurant || !form.plan_id || !price}>{tr("Start subscription")}</Button>
      </form>
    </Sheet>
  );
}

function RestaurantSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [restaurants] = useLoad<Restaurant[]>("/platform/restaurants?days=7");
  return <Select label={tr("Restaurant")} value={value} onChange={onChange} options={[{ value: "", label: tr("Choose a restaurant") }, ...(restaurants ?? []).map((r) => ({ value: r.id, label: r.name }))]} />;
}

function ChangeSheet({ sub, onClose, onDone }: { sub: SubscriptionRow; onClose: () => void; onDone: () => void }) {
  const { plans, catalog } = usePlans();
  const [form, setForm] = useState({ plan_id: String(sub.plan_id), interval: sub.interval as string, discount: String(sub.discount_percent), custom: fromMinor(sub.custom_price_minor) });
  const { run, busy } = useAction();
  return (
    <Sheet open onClose={onClose} title={tr("Change subscription")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api(`/platform/subscriptions/${sub.id}`, { method: "PATCH", body: { plan_id: Number(form.plan_id), interval: form.interval, discount_percent: Math.min(100, Math.max(0, Math.floor(Number(form.discount) || 0))), custom_price_minor: form.custom ? toMinor(form.custom) : null } });
        onDone();
      }, tr("Subscription changed")); }}>
        <p className="text-xs text-muted">{tr("The new price starts with the next invoice. Invoices already issued keep what they said.")}</p>
        <Select label={tr("Plan")} value={form.plan_id} onChange={(v) => setForm({ ...form, plan_id: v })} options={(plans ?? []).map((p) => ({ value: String(p.id), label: p.name }))} />
        <Select label={tr("Billing period")} value={form.interval} onChange={(v) => setForm({ ...form, interval: v })} options={(catalog?.intervals ?? ["month"]).map((i) => ({ value: i, label: tr(INTERVAL_TEXT[i]) }))} />
        <Field label={tr("Discount (%)")} inputMode="numeric" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} />
        <Field label={tr("Custom price per period")} inputMode="decimal" hint={tr("Leave empty to use the plan price")} value={form.custom} onChange={(e) => setForm({ ...form, custom: e.target.value })} />
        <Button type="submit" size="lg" loading={busy}>{tr("Save changes")}</Button>
      </form>
    </Sheet>
  );
}

/** The restaurant page's billing section: subscription, actions, history and invoices. */
export function BillingPanel({ restaurant }: { restaurant: { id: string; name: string } }) {
  const can = useCan();
  const [data, reload] = useLoad<RestaurantBilling>(`/platform/restaurants/${restaurant.id}/billing`);
  const [sheet, setSheet] = useState<"assign" | "change" | "cancel" | null>(null);
  const [invoice, setInvoice] = useState<string | null>(null);
  const [cancel, setCancel] = useState({ reason: "", immediately: false });
  const { run, busy } = useAction();
  if (!data) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;
  const s = data.subscription;
  const live = s !== null && ["active", "past_due", "trialing"].includes(s.status);
  const manage = can("plans.manage");
  const after = () => { setSheet(null); void reload(); };

  return (
    <div className="grid gap-4">
      <Panel title={tr("Subscription")} action={manage && (live
        ? <>
            <Button size="sm" variant="outline" onClick={() => setSheet("change")}>{tr("Change")}</Button>
            <Button size="sm" variant="outline" loading={busy} onClick={() => void run(async () => { await api(`/platform/subscriptions/${s.id}/renew`, { method: "POST" }); await reload(); }, tr("Next period billed"))}>{tr("Bill next period")}</Button>
            {s.cancel_at_period_end
              ? <Button size="sm" variant="outline" loading={busy} onClick={() => void run(async () => { await api(`/platform/subscriptions/${s.id}/resume`, { method: "POST" }); await reload(); }, tr("Cancellation undone"))}>{tr("Keep subscription")}</Button>
              : <Button size="sm" variant="danger" onClick={() => setSheet("cancel")}>{tr("Cancel")}</Button>}
          </>
        : <Button size="sm" onClick={() => setSheet("assign")}>{tr("Assign a plan")}</Button>)}>
        {!s ? <p className="text-sm text-muted">{tr("This restaurant has no subscription yet.")}</p> : (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-muted">{tr("Plan")}</dt><dd className="font-medium">{s.plan} · {tr(INTERVAL_TEXT[s.interval])} <StateBadge status={s.status} /></dd></div>
            <div><dt className="text-xs text-muted">{tr("Price per period")}</dt><dd className="df-price">{money(s.price_minor, s.currency)}{s.discount_percent > 0 && s.custom_price_minor === null && <span className="ml-1 text-xs text-muted">({tr("{0}% off", s.discount_percent)})</span>}{s.custom_price_minor !== null && <span className="ml-1 text-xs text-muted">({tr("custom")})</span>}</dd></div>
            <div><dt className="text-xs text-muted">{tr("Current period")}</dt><dd>{dateText(s.period_start)} – {dateText(s.period_end)}</dd></div>
            <div><dt className="text-xs text-muted">{tr("Per month")}</dt><dd className="df-price">{money(s.monthly_minor, s.currency)}</dd></div>
            {s.cancel_at_period_end && <div className="sm:col-span-2"><Badge tone="warning">{tr("Ends {0}: {1}", dateText(s.period_end), s.cancel_reason ?? "")}</Badge></div>}
            {s.status === "canceled" && <div className="sm:col-span-2 text-muted">{tr("Canceled {0}", dateText(s.canceled_at))}</div>}
          </dl>
        )}
        <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
          <div><dt className="text-xs text-muted">{tr("Collected from this restaurant")}</dt><dd className="df-price">{money(data.totals.collected_minor, data.currency)}</dd></div>
          <div><dt className="text-xs text-muted">{tr("Outstanding")}</dt><dd className="df-price">{money(data.totals.outstanding_minor, data.currency)}</dd></div>
        </dl>
      </Panel>

      <Panel title={tr("Invoices")} flush>
        {data.invoices.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No invoices yet.")}</p> : (
          <ul className="divide-y divide-line">
            {data.invoices.map((i) => (
              <li key={i.id}><button type="button" onClick={() => setInvoice(i.id)} className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-fg/4">
                <span><span className="font-mono text-xs">{i.number}</span> <span className="text-muted">{dateText(i.issued_at)}</span></span>
                <span className="flex items-center gap-3"><span className="df-price">{money(i.total_minor, data.currency)}</span><StateBadge status={i.status === "open" && new Date(i.due_at.replace(" ", "T") + "Z") < new Date() ? "overdue" : i.status} /></span>
              </button></li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={tr("Subscription history")} flush>
        {data.events.length === 0 ? <p className="p-4 text-sm text-muted">{tr("Nothing yet.")}</p> : (
          <ul className="divide-y divide-line">
            {data.events.map((e, i) => (
              <li key={i} className="flex justify-between gap-3 px-4 py-2 text-sm"><span>{tr(EVENT_TEXT[e.type] ?? e.type)}</span><span className="text-xs text-muted">{e.actor ? `${e.actor} · ` : ""}{dateText(e.at)}</span></li>
            ))}
          </ul>
        )}
      </Panel>

      {sheet === "assign" && <AssignSheet restaurant={restaurant} onClose={() => setSheet(null)} onDone={after} />}
      {sheet === "change" && s && <ChangeSheet sub={s} onClose={() => setSheet(null)} onDone={after} />}
      {sheet === "cancel" && s && (
        <Sheet open onClose={() => setSheet(null)} title={tr("Cancel subscription")} side="center">
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/platform/subscriptions/${s.id}/cancel`, { method: "POST", body: cancel }); after(); }, tr("Subscription canceled")); }}>
            <Field label={tr("Reason")} required maxLength={200} value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value })} />
            <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={cancel.immediately} onChange={(e) => setCancel({ ...cancel, immediately: e.target.checked })} />{tr("End it now instead of at the end of the paid period")}</label>
            <Button type="submit" variant="danger" size="lg" loading={busy} disabled={!cancel.reason.trim()}>{tr("Cancel subscription")}</Button>
          </form>
        </Sheet>
      )}
      {invoice && <InvoiceSheet id={invoice} onClose={() => setInvoice(null)} onChanged={() => void reload()} />}
    </div>
  );
}
