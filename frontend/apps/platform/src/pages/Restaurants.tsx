import { localeFor, tr } from "@dineflow/i18n";
import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Button, Card, Field, Icon, Select, Sheet, cx, useToast } from "@dineflow/ui";
import { api } from "../api";
import type { Restaurant } from "../types";
import { Empty, PageHeader, Panel, Pills, StatusBadge, StatusTiles, Trend, ago, flagText, money, num, periodItems, useAction, useLoad, type Days } from "../kit";

type Filter = "all" | "active" | "suspended" | "attention";
type Sort = "sales" | "orders" | "name" | "newest" | "last_order";
const MAX_COMPARE = 4;

/** Every restaurant in one place, with each one's figures for the chosen period. */
export function Restaurants() {
  const [days, setDays] = useState<Days>(30);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("orders");
  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [rows, reload] = useLoad<Restaurant[]>(`/platform/restaurants?days=${days}`, 60000);

  const currencies = useMemo(() => new Set((rows ?? []).map((r) => r.currency)), [rows]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (rows ?? []).filter((r) => (!q || r.name.toLowerCase().includes(q) || r.slug.includes(q))
      && (filter === "all" || (filter === "attention" ? r.flags.length > 0 : r.status === filter)));
    const by: Record<Sort, (a: Restaurant, b: Restaurant) => number> = {
      sales: (a, b) => b.period.sales - a.period.sales,
      orders: (a, b) => b.period.orders - a.period.orders,
      name: (a, b) => a.name.localeCompare(b.name),
      newest: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
      last_order: (a, b) => Date.parse(b.last_order_at ?? "1970-01-01") - Date.parse(a.last_order_at ?? "1970-01-01"),
    };
    return [...list].sort(by[sort]);
  }, [rows, query, filter, sort]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_COMPARE ? [...p, id] : p));
  const chosen = (rows ?? []).filter((r) => picked.includes(r.id));
  const count = (f: Filter) => (rows ?? []).filter((r) => (f === "all" ? true : f === "attention" ? r.flags.length > 0 : r.status === f)).length;

  return (
    <>
      <PageHeader title={tr("Restaurants")} subtitle={tr("Everyone on DineFlow. Figures cover the last {0} days.", days)}
        action={<Button onClick={() => setAdding(true)}><Icon name="plus" size={16} />{tr("Add restaurant")}</Button>} />

      <div className="mb-5">
        <StatusTiles label={tr("Filter by status")} value={filter} onChange={(v) => setFilter(v as Filter)} items={[
          { value: "all", label: tr("All restaurants"), count: count("all"), tone: "primary", icon: "table" },
          { value: "active", label: tr("Active"), count: count("active"), tone: "success", icon: "check" },
          { value: "suspended", label: tr("Suspended"), count: count("suspended"), tone: "danger", icon: "close" },
          { value: "attention", label: tr("Need attention"), count: count("attention"), tone: "warning", icon: "orders" },
        ]} />
      </div>

      <div className="mb-4 grid gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-72"><Field label={tr("Search by name")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <Select label={tr("Sort by")} value={sort} onChange={(v) => setSort(v as Sort)} options={[
            { value: "orders", label: tr("Most orders") },
            ...(currencies.size <= 1 ? [{ value: "sales", label: tr("Highest sales") }] : []),
            { value: "last_order", label: tr("Latest order") },
            { value: "newest", label: tr("Newest") },
            { value: "name", label: tr("Name") },
          ]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Pills label={tr("Show")} value={filter} onChange={setFilter} items={[
            { value: "all", label: tr("All {0}", count("all")) }, { value: "active", label: tr("Active {0}", count("active")) },
            { value: "suspended", label: tr("Suspended {0}", count("suspended")) }, { value: "attention", label: tr("Needs attention {0}", count("attention")) },
          ]} />
          <Pills label={tr("Period")} value={days} onChange={setDays} items={periodItems()} />
        </div>
      </div>

      {chosen.length >= 2 && <Compare rows={chosen} onRemove={toggle} onClear={() => setPicked([])} />}

      {!rows ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : shown.length === 0 ? (
        <Empty icon="table">{rows.length === 0 ? tr("No restaurants yet. Add the first one with the button above.") : tr("No restaurant matches.")}</Empty>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[62rem] text-sm">
              <thead className="bg-low text-left text-xs text-muted">
                <tr>
                  <th className="w-10 px-3 py-2.5"><span className="sr-only">{tr("Compare")}</span></th>
                  <th className="px-3 py-2.5 font-medium">{tr("Restaurant")}</th>
                  <th className="px-3 py-2.5 font-medium">{tr("Status")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{tr("Orders")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{tr("Sales")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{tr("Average order")}</th>
                  <th className="px-3 py-2.5 font-medium">{tr("Rating")}</th>
                  <th className="px-3 py-2.5 font-medium">{tr("Last order")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{tr("AI requests")}</th>
                  <th className="px-3 py-2.5 font-medium">{tr("Joined")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((r) => (
                  <tr key={r.id} className={cx("hover:bg-low/60", r.status === "suspended" && "opacity-70")}>
                    <td className="px-3 py-3">
                      <input type="checkbox" className="size-4 cursor-pointer accent-primary" aria-label={tr("Compare {0}", r.name)} checked={picked.includes(r.id)}
                        disabled={!picked.includes(r.id) && picked.length >= MAX_COMPARE} onChange={() => toggle(r.id)} />
                    </td>
                    <td className="px-3 py-3">
                      <Link to={`/restaurants/${r.id}`} className="font-medium hover:text-primary">{r.name}</Link>
                      <span className="block text-xs text-muted">{r.slug} · {r.currency}</span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={r.status} />
                        {r.flags.length > 0 && <Badge tone="warning" title={r.flags.map(flagText).join("\n")}>{tr("{0} to check", r.flags.length)}</Badge>}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right"><span className="df-price">{num(r.period.orders)}</span> <Trend percent={r.period.trend_percent} /></td>
                    <td className="df-price px-3 py-3 text-right">{money(r.period.sales, r.currency)}</td>
                    <td className="df-price px-3 py-3 text-right">{r.period.orders ? money(r.period.average_order, r.currency) : "–"}</td>
                    <td className="px-3 py-3">{r.period.rating === null ? <span className="text-muted">–</span> : <>★ {r.period.rating} <span className="text-xs text-muted">({r.period.reviews})</span></>}</td>
                    <td className="px-3 py-3 whitespace-nowrap">{ago(r.last_order_at)}</td>
                    <td className="px-3 py-3 text-right">{r.period.ai_requests ? <>{num(r.period.ai_requests)}{r.period.ai_failed > 0 && <span className="text-xs text-danger"> ({tr("{0} failed", r.period.ai_failed)})</span>}</> : <span className="text-muted">–</span>}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-muted">{new Date(r.created_at).toLocaleDateString(localeFor(), { dateStyle: "medium" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-4 py-2.5 text-xs text-muted">
            {tr("Tick up to {0} restaurants to compare them side by side. Sales are the total of orders that were not cancelled.", MAX_COMPARE)}
          </p>
        </Card>
      )}

      <AddRestaurant open={adding} onClose={() => setAdding(false)} onDone={reload} />
    </>
  );
}

/** Side by side. The best value in a row is marked, but money is only compared within one currency. */
function Compare({ rows, onRemove, onClear }: { rows: Restaurant[]; onRemove: (id: string) => void; onClear: () => void }) {
  const sameCurrency = new Set(rows.map((r) => r.currency)).size === 1;
  const lines: { label: string; get: (r: Restaurant) => string; best?: (r: Restaurant) => number | null }[] = [
    { label: tr("Status"), get: (r) => (r.status === "active" ? tr("Active") : tr("Suspended")) },
    { label: tr("Orders"), get: (r) => num(r.period.orders), best: (r) => r.period.orders },
    { label: tr("Change in orders"), get: (r) => (r.period.trend_percent === null ? "–" : `${r.period.trend_percent > 0 ? "+" : ""}${r.period.trend_percent}%`), best: (r) => r.period.trend_percent },
    { label: tr("Sales"), get: (r) => money(r.period.sales, r.currency), best: sameCurrency ? (r) => r.period.sales : undefined },
    { label: tr("Average order"), get: (r) => (r.period.orders ? money(r.period.average_order, r.currency) : "–"), best: sameCurrency ? (r) => (r.period.orders ? r.period.average_order : null) : undefined },
    { label: tr("Cancelled orders"), get: (r) => num(r.period.cancelled) },
    { label: tr("Rating"), get: (r) => (r.period.rating === null ? "–" : `★ ${r.period.rating} (${r.period.reviews})`), best: (r) => r.period.rating },
    { label: tr("AI requests"), get: (r) => num(r.period.ai_requests), best: (r) => r.period.ai_requests },
    { label: tr("Last order"), get: (r) => ago(r.last_order_at) },
    { label: tr("Tables"), get: (r) => num(r.tables) },
    { label: tr("Menu items"), get: (r) => num(r.menu_items) },
    { label: tr("Staff accounts"), get: (r) => num(r.staff) },
  ];
  return (
    <Panel title={tr("Comparison")} flush className="mb-4" action={<Button size="sm" variant="outline" onClick={onClear}>{tr("Clear")}</Button>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-line bg-low text-left">
              <th className="px-4 py-2.5"><span className="sr-only">{tr("Measure")}</span></th>
              {rows.map((r) => (
                <th key={r.id} className="px-4 py-2.5 font-semibold">
                  <Link to={`/restaurants/${r.id}`} className="hover:text-primary">{r.name}</Link>
                  <button type="button" onClick={() => onRemove(r.id)} aria-label={tr("Remove {0} from the comparison", r.name)} className="ml-2 cursor-pointer text-muted hover:text-fg">✕</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {lines.map((l) => {
              const values = l.best ? rows.map((r) => l.best!(r)) : [];
              const top = values.some((v) => v !== null) ? Math.max(...values.map((v) => v ?? -Infinity)) : null;
              return (
                <tr key={l.label}>
                  <th scope="row" className="px-4 py-2.5 text-left text-xs font-medium text-muted">{l.label}</th>
                  {rows.map((r, i) => {
                    const isTop = top !== null && values.length > 1 && values[i] === top && values.filter((v) => v === top).length === 1;
                    return <td key={r.id} className={cx("px-4 py-2.5", isTop && "font-semibold text-success")}>{l.get(r)}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!sameCurrency && <p className="border-t border-line px-4 py-2.5 text-xs text-muted">{tr("These restaurants use different currencies, so sales are shown but not compared.")}</p>}
    </Panel>
  );
}

function AddRestaurant({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => Promise<unknown> }) {
  const go = useNavigate();
  const { run, busy } = useAction();
  const toast = useToast();
  const [form, setForm] = useState({ restaurant_name: "", owner_name: "", owner_email: "", currency: "BDT", timezone: "Asia/Dhaka", locale: "en" });
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const r = await api<{ data: { id: string; invite_sent: boolean } }>("/platform/restaurants", { method: "POST", body: form });
      await onDone();
      setForm((f) => ({ ...f, restaurant_name: "", owner_name: "", owner_email: "" }));
      onClose();
      go(`/restaurants/${r.data.id}`);
      toast(r.data.invite_sent ? tr("Restaurant created. The owner was emailed a link to choose a password.")
        : tr("Restaurant created, but the email could not be sent. Open it and use Send password link."));
    });
  }

  return (
    <Sheet open={open} onClose={onClose} title={tr("Add a restaurant")} side="center">
      <form onSubmit={submit} className="grid gap-4">
        <Field label={tr("Restaurant name")} required maxLength={120} value={form.restaurant_name} onChange={(e) => set("restaurant_name")(e.target.value)} />
        <Field label={tr("Owner name")} required maxLength={120} value={form.owner_name} onChange={(e) => set("owner_name")(e.target.value)} />
        <Field label={tr("Owner email")} type="email" required maxLength={190} hint={tr("They get a link to choose their own password. No password is shown or stored here.")} value={form.owner_email} onChange={(e) => set("owner_email")(e.target.value)} />
        <Select label={tr("Currency")} value={form.currency} onChange={set("currency")} options={["BDT", "USD", "INR", "GBP", "EUR"].map((c) => ({ value: c, label: c }))} />
        <Field label={tr("Time zone")} required value={form.timezone} onChange={(e) => set("timezone")(e.target.value)} hint={tr("For example Asia/Dhaka")} />
        <Select label={tr("Language")} value={form.locale} onChange={set("locale")} options={[{ value: "en", label: "English" }, { value: "bn", label: "বাংলা" }]} />
        <Button type="submit" size="lg" loading={busy}>{tr("Create restaurant")}</Button>
      </form>
    </Sheet>
  );
}
