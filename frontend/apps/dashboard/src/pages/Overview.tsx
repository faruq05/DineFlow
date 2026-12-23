import { localeFor, tr } from "@dineflow/i18n";
/** The home screen: today's numbers, what needs attention and what the kitchen is doing. */
import { useNavigate } from "react-router-dom";
import { formatMoney, type OrderStatus } from "@dineflow/mocks";
import { Badge, Button, Icon, Photo, cx, scene } from "@dineflow/ui";
import type { ApiOrder, Bill, ServiceRequest, Table } from "../api";
import { DayBars, DishThumb, Panel, ShareBars, Stat, Stats, clock, minutesSince, tableNo, today, useDishes, useLoad, type Daily } from "../kit";

const TONE: Partial<Record<OrderStatus, "primary" | "warning" | "success" | "neutral">> = { New: "primary", Accepted: "warning", Preparing: "warning", Ready: "success" };

interface Props { name: string; restaurant: string; owner: boolean; orders: ApiOrder[]; requests: ServiceRequest[] }

export function Overview({ name, restaurant, owner, orders, requests }: Props) {
  const go = useNavigate();
  const [tables] = useLoad<Table[]>("/dashboard/tables", 15000);
  const [bills] = useLoad<Bill[]>("/dashboard/bills", 5000);
  const active = orders.filter((o) => ["New", "Accepted", "Preparing", "Ready"].includes(o.status))
    .sort((a, b) => Date.parse(b.placed_at) - Date.parse(a.placed_at));
  const open = (tables ?? []).filter((t) => t.is_active).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const due = (bills ?? []).reduce((n, b) => n + b.totals.due, 0);
  const busy = bills?.length ?? 0;
  const occupied = bills ? String(busy) : "…";
  const hour = new Date().getHours();

  return (
    <section>
      <div className="relative isolate mb-4 flex flex-wrap items-end justify-between gap-3 overflow-hidden rounded-lg bg-fg p-5 text-white shadow-pop sm:p-6">
        <Photo src={scene("open-hall")} eager className="absolute inset-0 -z-20 size-full" />
        <div aria-hidden className="df-scrim-side absolute inset-0 -z-10" />
        <div className="min-w-0">
          <p className="df-eyebrow opacity-80">{new Date().toLocaleDateString(localeFor(), { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="mt-1 text-2xl sm:text-3xl">{hour < 12 ? tr("Good morning") : hour < 17 ? tr("Good afternoon") : tr("Good evening")}, {name.split(" ")[0]}</h1>
          <p className="mt-1 text-sm opacity-85">{restaurant} · {active.length}{" "}{tr("orders in progress ·")}{" "}{occupied}{" "}{tr("tables occupied")}</p>
        </div>
        <div className="sm:hidden"><Button onClick={() => go("/take-order")}><Icon name="plus" size={16} />{tr("New order")}</Button></div>
      </div>

      {owner ? <OwnerStats busy={occupied} total={open.length} due={due} /> : (
        <Stats>
          <Stat icon="table" tone="secondary" label={tr("Tables occupied")} value={`${busy} / ${open.length}`} hint={tr("{0} free now", open.length - busy)} />
          <Stat icon="flame" tone="accent" label={tr("Orders in progress")} value={String(active.length)} hint={tr("{0} ready to serve", active.filter((o) => o.status === "Ready").length)} />
          <Stat icon="bell" label={tr("Guests waiting")} value={String(requests.length)} hint={tr("Calls and bill requests")} />
          <Stat icon="bill" tone="success" label={tr("Still to collect")} value={formatMoney(due)} hint={tr("On open tables")} />
        </Stats>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 content-start gap-4">
          {owner && <Sales />}
          {orders.length > 0 && (
            <Panel title={tr("Orders by status")}>
              <StatusStack orders={orders} />
            </Panel>
          )}
          <Panel title={tr("Live orders")} flush action={<Button size="sm" variant="ghost" onClick={() => go("/orders")}>{tr("View all")}</Button>}>
            {active.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No orders in progress.")}</p> : (
              <ul className="divide-y divide-line">
                {active.slice(0, 8).map((o) => (
                  <li key={o.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[3rem_minmax(0,1fr)_5rem_6rem_7rem]">
                    <span className="grid size-11 place-items-center rounded-md bg-low font-display font-bold">{tableNo(o.table)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
                      <span className="block font-mono text-xs text-muted">{o.number} · {clock(o.placed_at)}</span>
                    </span>
                    <span className={cx("hidden font-mono text-xs md:block", minutesSince(o.placed_at) >= 15 ? "font-semibold text-danger" : "text-muted")}>{minutesSince(o.placed_at)}{" "}{tr("min")}</span>
                    <span className="df-price hidden text-right text-sm md:block">{formatMoney(o.totals.total)}</span>
                    <span className="justify-self-end"><Badge tone={TONE[o.status] ?? "neutral"}>{tr(o.status)}</Badge></span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {owner && <TopDishes />}
        </div>

        <div className="grid min-w-0 content-start gap-4 max-xl:order-first md:max-xl:grid-cols-2">
          <Panel title={tr("Needs attention")} flush>
            {requests.length === 0 ? <p className="p-4 text-sm text-muted">{tr("All quiet. No one is waiting.")}</p> : (
              <ul className="divide-y divide-line">
                {requests.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"><Icon name={r.type === "bill" ? "bill" : "bell"} size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{tr("Table")}{" "}{tableNo(r.table)}</span>
                      <span className="block text-xs text-muted">{r.type === "bill" ? tr("Wants the bill") : tr("Called a server")} · {minutesSince(r.at)}{" "}{tr("min")}</span>
                    </span>
                    <Button size="sm" variant="soft" onClick={() => go("/alerts")}>{tr("Open")}</Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={tr("Tables")} action={<span className="text-xs text-muted">{busy}{" "}{tr("of")}{" "}{open.length}{" "}{tr("in use")}</span>}>
            <ul className="grid grid-cols-4 gap-2">
              {open.map((t) => {
                const bill = bills?.find((b) => b.table_id === t.id);
                const call = requests.some((r) => r.table_id === t.id);
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => go(bill ? `/bills?session=${bill.id}` : `/take-order?table=${t.id}`)}
                      title={tr("Table {0}: {1}", tableNo(t.name), call ? "waiting" : bill ? "occupied" : "free")}
                      className={cx("grid aspect-square w-full cursor-pointer place-items-center rounded-md border text-center transition hover:shadow-card",
                        call ? "border-accent bg-accent/30" : bill ? "border-primary bg-primary text-primary-fg" : "border-line bg-low")}>
                      <span><span className="block font-display font-bold leading-tight">{tableNo(t.name)}</span><span className="block text-[0.65rem] opacity-80">{call ? tr("Waiting") : bill ? tr("Busy") : tr("Free")}</span></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      </div>
    </section>
  );
}

function OwnerStats({ busy, total, due }: { busy: string; total: number; due: number }) {
  const [r] = useLoad<Daily>(`/dashboard/reports/daily?date=${today()}`, 30000);
  return (
    <Stats>
      <Stat icon="chart" label={tr("Sales today")} value={r ? formatMoney(r.sales) : "…"} hint={r ? tr("{0} collected", formatMoney(r.paid.cash + r.paid.card + r.paid.online)) : undefined} />
      <Stat icon="orders" tone="accent" label={tr("Orders today")} value={r ? String(r.orders) : "…"} hint={r ? tr("{0} cancelled", r.cancelled) : undefined} />
      <Stat icon="coin" tone="success" label={tr("Average order")} value={r ? formatMoney(r.average) : "…"} hint={tr("Before refunds")} />
      <Stat icon="table" tone="secondary" label={tr("Tables occupied")} value={`${busy} / ${total}`} hint={tr("{0} still to collect", formatMoney(due))} />
    </Stats>
  );
}

function Sales() {
  const [r] = useLoad<Daily>(`/dashboard/reports/daily?date=${today()}`, 30000);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <Panel title={tr("Sales, last 7 days")}>{r && <DayBars days={r.week} selected={r.date} />}</Panel>
      <Panel title={tr("Paid today by")}>
        {r && <ShareBars rows={(["cash", "card", "online"] as const).map((m) => ({ label: tr(m), value: r.paid[m], shown: formatMoney(r.paid[m]) }))} />}
      </Panel>
    </div>
  );
}

function TopDishes() {
  const go = useNavigate();
  const [r] = useLoad<Daily>(`/dashboard/reports/daily?date=${today()}`);
  const dishes = useDishes();
  if (!r || r.top.length === 0) return null;
  return (
    <Panel title={tr("Top dishes today")} action={<Button size="sm" variant="ghost" onClick={() => go("/report")}>{tr("Full report")}</Button>}>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {r.top.slice(0, 4).map((t) => (
          <li key={t.name} className="overflow-hidden rounded-md border border-line">
            <DishThumb dish={dishes.get(t.name)} className="aspect-[4/3] w-full rounded-none text-4xl" />
            <div className="p-2.5">
              <p className="truncate text-sm font-medium">{t.name}</p>
              <p className="flex justify-between gap-2 text-xs text-muted"><span>{t.qty}{" "}{tr("sold")}</span><span className="df-price text-fg">{formatMoney(t.revenue)}</span></p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const STATUS_BAR: Record<string, string> = {
  New: "bg-primary", Accepted: "bg-[var(--c-warning,#b45309)]", Preparing: "bg-[var(--c-info,#0e7490)]",
  Ready: "bg-[var(--c-success,#15803d)]", Served: "bg-[var(--c-secondary,#4a6360)]", Completed: "bg-[var(--c-success,#15803d)]", Cancelled: "bg-[var(--c-danger,#ba1a1a)]",
};
const STATUS_ORDER = ["New", "Accepted", "Preparing", "Ready", "Served", "Completed", "Cancelled"] as const;

/** One stacked bar of every order on screen, coloured by status, with counts underneath. */
function StatusStack({ orders }: { orders: ApiOrder[] }) {
  const counts = STATUS_ORDER.map((s) => ({ status: s, n: orders.filter((o) => o.status === s).length })).filter((c) => c.n > 0);
  const total = orders.length;
  return (
    <div className="grid gap-3">
      <div className="flex h-3 overflow-hidden rounded-full bg-high" role="img" aria-label={tr("Orders by status")}>
        {counts.map((c) => (
          <span key={c.status} className={cx("h-full", STATUS_BAR[c.status])} style={{ width: `${(c.n / total) * 100}%` }} title={`${tr(c.status)}: ${c.n}`} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {counts.map((c) => (
          <li key={c.status} className="flex items-center gap-2">
            <span className={cx("size-2.5 rounded-full", STATUS_BAR[c.status])} />
            <span>{tr(c.status)}</span>
            <span className="df-price font-semibold">{c.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
