import { localeFor, tr } from "@dineflow/i18n";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Button, Card, Field, Select, Sheet, Switch } from "@dineflow/ui";
import { api } from "../api";
import type { Detail } from "../types";
import { DailyChart, Empty, NotTracked, PageHeader, Panel, Pills, ShareBars, Stat, ToneBars, Stats, StatusBadge, ago, flagText, money, num, periodItems, rulesText, trendText, useAction, useCan, useLoad, type Days } from "../kit";
import { actionText } from "./Activity";
import { BillingPanel } from "./Subscriptions";

const STATUSES = ["New", "Accepted", "Preparing", "Ready", "Served", "Completed", "Cancelled"];

/** One restaurant: its status, how busy it is, what it sells, and the few things a platform admin may do to it. */
export function RestaurantPage() {
  const { id = "" } = useParams();
  const [days, setDays] = useState<Days>(30);
  const [metric, setMetric] = useState<"orders" | "sales">("orders");
  const [editing, setEditing] = useState(false);
  const [suspending, setSuspending] = useState(false);
  const [data, reload] = useLoad<Detail>(`/platform/restaurants/${id}?days=${days}`, 60000);
  const { run, busy } = useAction();
  const can = useCan();

  if (!data) {
    return (
      <>
        <Link to="/restaurants" className="mb-3 inline-block text-sm text-primary underline">{tr("All restaurants")}</Link>
        <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>
      </>
    );
  }

  const cur = data.currency;
  const p = data.period;
  const suspended = data.status === "suspended";
  const chart = data.daily.map((d) => ({ date: d.date, value: metric === "orders" ? d.orders : d.sales }));
  const format = (n: number) => (metric === "orders" ? num(n) : money(n, cur));
  const cancelRate = p.orders + p.cancelled > 0 ? Math.round((p.cancelled / (p.orders + p.cancelled)) * 100) : null;
  const hours = Array.from({ length: 24 }, (_, h) => data.peak_hours.find((x) => x.hour === h)?.orders ?? 0);
  const busiest = Math.max(...hours);
  const STATUS_TONE: Record<string, "primary" | "success" | "warning" | "info" | "danger"> = { Served: "info", Completed: "success", Cancelled: "danger", Paid: "success", Open: "warning" };
  const statusRows = STATUSES.filter((s) => data.orders_by_status[s]).map((s) => ({ label: tr(s), value: data.orders_by_status[s]!, shown: num(data.orders_by_status[s]!), tone: STATUS_TONE[s] ?? "primary" }));

  const activate = () => void run(async () => { await api(`/platform/restaurants/${id}/activate`, { method: "POST" }); await reload(); }, tr("Restaurant activated"));
  const setOnline = (enabled: boolean) => void run(async () => { await api(`/platform/restaurants/${id}/online-payments`, { method: "PUT", body: { enabled } }); await reload(); }, enabled ? tr("Online payment turned on") : tr("Online payment turned off"));
  const setOtp = (enabled: boolean) => void run(async () => { await api(`/platform/restaurants/${id}/otp`, { method: "PUT", body: { enabled } }); await reload(); }, enabled ? tr("Phone code turned on") : tr("Phone code turned off"));
  const features = [
    { label: tr("Guest online payment"), on: data.online_payments_enabled, set: setOnline, hint: data.online_payments_enabled ? tr("On. Guests can pay online if a payment method is set up.") : tr("Off. Guests pay at the restaurant only.") },
    { label: tr("Phone code (OTP) before ordering"), on: data.otp_enabled, set: setOtp, hint: data.otp_enabled ? tr("On. Guests confirm their phone with a code before ordering.") : tr("Off. Guests order without a code.") },
  ];
  const invite = () => void run(async () => {
    const r = await api<{ data: { invite_sent: boolean } }>(`/platform/restaurants/${id}/invitation`, { method: "POST" });
    if (!r.data.invite_sent) throw new Error(tr("The email could not be sent. Check the mail settings and try again."));
    await reload();
  }, tr("A link to choose a password was emailed to the owner"));

  return (
    <>
      <Link to="/restaurants" className="mb-3 inline-block text-sm text-primary underline">{tr("All restaurants")}</Link>
      <PageHeader title={data.name} subtitle={`${data.slug} · ${cur} · ${data.timezone} · ${tr("joined")} ${new Date(data.created_at).toLocaleDateString(localeFor(), { dateStyle: "medium" })}`}
        action={
          <>
            <StatusBadge status={data.status} />
            <Button variant="outline" onClick={() => setEditing(true)}>{tr("Edit details")}</Button>
            {suspended
              ? <Button loading={busy} onClick={activate}>{tr("Activate")}</Button>
              : <Button variant="danger" onClick={() => setSuspending(true)}>{tr("Suspend")}</Button>}
          </>
        } />

      {suspended && (
        <Card role="status" className="mb-4 border-danger/40 bg-danger/8 p-4 text-sm">
          <p className="font-semibold text-danger">{tr("This restaurant is suspended")}</p>
          <p className="mt-1 text-muted">{data.suspended_at && tr("Since {0}.", new Date(data.suspended_at).toLocaleString(localeFor(), { dateStyle: "medium", timeStyle: "short" }))}</p>
          <p className="mt-1 text-muted">{data.suspended_reason ? tr("Reason: {0}", data.suspended_reason) : tr("No reason was written.")}</p>
          <p className="mt-1 text-muted">{tr("Staff are signed out and guests cannot order. Nothing was deleted.")}</p>
        </Card>
      )}
      {can("plans.view") && <div className="mb-4"><BillingPanel restaurant={{ id: data.id, name: data.name }} /></div>}
      {data.flags.length > 0 && (
        <Card role="status" className="mb-4 border-warning/40 bg-warning/8 p-4 text-sm">
          <p className="font-semibold text-warning">{tr("Worth a look")}</p>
          <ul className="mt-1 grid list-disc gap-0.5 pl-4">{data.flags.map((f) => <li key={f.kind}>{flagText(f)}</li>)}</ul>
          <details className="mt-2 text-xs text-muted">
            <summary className="cursor-pointer font-medium text-fg">{tr("When does a warning appear?")}</summary>
            <ul className="mt-2 grid list-disc gap-1 pl-4">{rulesText(data.rules).map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
        </Card>
      )}

      <div className="mb-4 flex justify-end"><Pills label={tr("Period")} value={days} onChange={setDays} items={periodItems()} /></div>
      <Stats>
        <Stat icon="orders" tone="success" label={tr("Orders in {0} days", days)} value={num(p.orders)} hint={trendText(p.trend_percent)} />
        <Stat icon="coin" tone="secondary" label={tr("Sales")} value={money(p.sales, cur)} hint={tr("All time {0}", money(data.sales_all, cur))} />
        <Stat icon="bill" label={tr("Average order")} value={p.orders ? money(p.average_order, cur) : "–"} hint={p.orders ? undefined : tr("No orders in this period")} />
        <Stat icon="undo" tone="danger" label={tr("Cancelled orders")} value={num(p.cancelled)} hint={cancelRate === null ? undefined : tr("{0}% of orders placed", cancelRate)} />
      </Stats>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
        <div className="grid min-w-0 gap-4">
          <Panel title={metric === "orders" ? tr("Orders per day") : tr("Sales per day")} action={<Pills label={tr("Show")} value={metric} onChange={setMetric} items={[{ value: "orders", label: tr("Orders") }, { value: "sales", label: tr("Sales") }]} />}>
            <DailyChart days={chart} format={format} label={metric === "orders" ? tr("Orders per day") : tr("Sales per day")} />
            <p className="mt-3 text-xs text-muted">{tr("Days follow this restaurant's own time zone ({0}).", data.timezone)}</p>
          </Panel>

          <div className="grid gap-4 md:grid-cols-2">
            <Panel title={tr("Orders by status")}>
              {statusRows.length === 0 ? <p className="text-sm text-muted">{tr("No orders in this period.")}</p> : <ToneBars rows={statusRows} />}
            </Panel>
            <Panel title={tr("Best sellers")} flush>
              {data.top_dishes.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No orders in this period.")}</p> : (
                <ol className="divide-y divide-line">
                  {data.top_dishes.map((d) => (
                    <li key={d.name} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0 flex-1 truncate">{d.name}</span>
                      <span className="df-price">{tr("{0} sold", num(d.qty))}</span>
                      <span className="df-price hidden w-24 text-right sm:block">{money(d.revenue, cur)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          </div>

          <Panel title={tr("Busy hours")}>
            {busiest === 0 ? <p className="text-sm text-muted">{tr("No orders in this period.")}</p> : (
              <>
                <ol className="flex h-28 items-stretch gap-0.5" aria-label={tr("Orders by hour of the day")}>
                  {hours.map((n, h) => (
                    <li key={h} className="group flex min-w-0 flex-1 flex-col justify-end border-b border-line" title={`${h}:00 · ${tr("{0} orders", n)}`}>
                      <span className="block w-full rounded-t-[3px] bg-primary/55 group-hover:bg-primary" style={{ height: `${n ? Math.max(4, (n / busiest) * 100) : 0}%` }} />
                      <span className="sr-only">{h}:00, {tr("{0} orders", n)}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-1.5 flex justify-between text-xs text-muted"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
              </>
            )}
          </Panel>

          <Panel title={tr("Additional features")}>
            <ul className="grid gap-3 text-sm">
              {features.map((f) => (
                <li key={f.label} className="flex items-center justify-between gap-3">
                  <span><span className="block font-semibold">{f.label}</span><span className="text-muted">{f.hint}</span></span>
                  {can("restaurants.manage")
                    ? <Switch label={f.label} checked={f.on} onChange={(v) => { if (!busy) f.set(v); }} />
                    : <Badge tone={f.on ? "success" : "warning"}>{f.on ? tr("On") : tr("Off")}</Badge>}
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="grid min-w-0 gap-4">
          <Panel title={tr("Owner and team")}>
            <ul className="grid gap-2 text-sm">
              {data.owners.map((o) => (
                <li key={o.email}><span className="block font-medium">{o.name}</span><a href={`mailto:${o.email}`} className="text-xs text-muted underline">{o.email}</a></li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted">{tr("{0} owner, {1} waiter, {2} kitchen accounts", data.staff_by_role.owner, data.staff_by_role.waiter, data.staff_by_role.kitchen)}</p>
            <Button className="mt-3" size="sm" variant="outline" loading={busy} onClick={invite}>{tr("Send password link")}</Button>
          </Panel>

          <Panel title={tr("Setup")}>
            <dl className="grid gap-2 text-sm">
              {([
                [tr("Tables"), tr("{0} ({1} with a QR code)", num(data.tables), num(data.tables_with_qr))],
                [tr("Menu items"), tr("{0} ({1} available)", num(data.menu_items), num(data.items_available))],
                [tr("Last order"), ago(data.last_order_at)],
                [tr("Language"), data.locale === "bn" ? "বাংলা" : "English"],
              ] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>)}
            </dl>
          </Panel>

          <Panel title={tr("Money collected")}>
            <ShareBars rows={[
              { label: tr("Cash"), value: data.collected.cash, shown: money(data.collected.cash, cur) },
              { label: tr("Card"), value: data.collected.card, shown: money(data.collected.card, cur) },
              { label: tr("Online"), value: data.collected.online, shown: money(data.collected.online, cur) },
            ]} />
            <p className="mt-3 text-xs text-muted">{tr("Paid at the table in this period. Refunded: {0}.", money(data.collected.refunded, cur))}</p>
          </Panel>

          <Panel title={tr("Reviews and AI waiter")}>
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">{tr("Guest rating")}</dt><dd>{p.rating === null ? tr("No reviews yet") : `★ ${p.rating} (${num(p.reviews)})`}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">{tr("AI requests")}</dt><dd>{data.ai.requests ? `${num(data.ai.requests)} (${tr("{0} failed", num(data.ai.failed))})` : tr("None yet")}</dd></div>
              {data.ai.requests > 0 && <div className="flex justify-between gap-3"><dt className="text-muted">{tr("AI tokens")}</dt><dd>{num(data.ai.tokens_in + data.ai.tokens_out)}</dd></div>}
              {data.ai.ok > 0 && <div className="flex justify-between gap-3"><dt className="text-muted">{tr("Average reply time")}</dt><dd>{(data.ai.latency_ms / 1000).toFixed(1)} s</dd></div>}
            </dl>
          </Panel>

          <Panel title={tr("Not tracked yet")}>
            <NotTracked keys={data.unavailable} />
          </Panel>

          <Panel title={tr("Recent platform actions")} flush>
            {data.recent_actions.length === 0 ? <p className="p-4 text-sm text-muted">{tr("Nothing yet.")}</p> : (
              <ul className="divide-y divide-line">
                {data.recent_actions.map((a) => (
                  <li key={a.id} className="px-4 py-2.5 text-sm"><span className="block">{actionText(a.action)}</span><span className="text-xs text-muted">{a.actor} · {ago(a.at)}</span></li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {!suspended && data.status === "active" && p.orders === 0 && data.orders === 0 && <div className="mt-4"><Empty icon="orders">{tr("This restaurant has not received an order yet.")}</Empty></div>}
      <Edit open={editing} onClose={() => setEditing(false)} data={data} onSaved={reload} />
      <Suspend open={suspending} onClose={() => setSuspending(false)} id={id} name={data.name} onDone={reload} />
    </>
  );
}

function Edit({ open, onClose, data, onSaved }: { open: boolean; onClose: () => void; data: Detail; onSaved: () => Promise<unknown> }) {
  const { run, busy } = useAction();
  const [name, setName] = useState(data.name);
  const [timezone, setTimezone] = useState(data.timezone);
  const [locale, setLocale] = useState(data.locale);
  function save(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api(`/platform/restaurants/${data.id}`, { method: "PATCH", body: { name: name.trim(), timezone: timezone.trim(), locale } });
      await onSaved();
      onClose();
    }, tr("Saved"));
  }
  return (
    <Sheet open={open} onClose={onClose} title={tr("Edit details")} side="center">
      <form onSubmit={save} className="grid gap-4">
        <Field label={tr("Restaurant name")} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        <Field label={tr("Time zone")} required value={timezone} onChange={(e) => setTimezone(e.target.value)} />
        <Select label={tr("Language")} value={locale} onChange={setLocale} options={[{ value: "en", label: "English" }, { value: "bn", label: "বাংলা" }]} />
        <p className="text-xs text-muted">{tr("The currency cannot be changed after a restaurant has started.")}</p>
        <Button type="submit" size="lg" loading={busy}>{tr("Save changes")}</Button>
      </form>
    </Sheet>
  );
}

function Suspend({ open, onClose, id, name, onDone }: { open: boolean; onClose: () => void; id: string; name: string; onDone: () => Promise<unknown> }) {
  const { run, busy } = useAction();
  const [reason, setReason] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api(`/platform/restaurants/${id}/suspend`, { method: "POST", body: { reason: reason.trim() || null } });
      await onDone();
      setReason("");
      onClose();
    }, tr("Restaurant suspended"));
  }
  return (
    <Sheet open={open} onClose={onClose} title={tr("Suspend {0}?", name)} side="center">
      <form onSubmit={submit} className="grid gap-4">
        <p className="text-sm">{tr("Staff are signed out at once and cannot sign in. Guests cannot scan or order. Orders, menu and settings stay exactly as they are, and you can activate the restaurant again at any time.")}</p>
        <Field label={tr("Reason (only DineFlow sees this)")} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button type="submit" variant="danger" size="lg" loading={busy}>{tr("Suspend restaurant")}</Button>
      </form>
    </Sheet>
  );
}

