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
          <p className="df-eyebrow opacity-80">{new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="mt-1 text-2xl sm:text-3xl">{hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, {name.split(" ")[0]}</h1>
          <p className="mt-1 text-sm opacity-85">{restaurant} · {active.length} orders in progress · {occupied} tables occupied</p>
        </div>
        <div className="sm:hidden"><Button onClick={() => go("/take-order")}><Icon name="plus" size={16} />New order</Button></div>
      </div>

      {owner ? <OwnerStats busy={occupied} total={open.length} due={due} /> : (
        <Stats>
          <Stat icon="table" tone="secondary" label="Tables occupied" value={`${busy} / ${open.length}`} hint={`${open.length - busy} free now`} />
          <Stat icon="flame" tone="accent" label="Orders in progress" value={String(active.length)} hint={`${active.filter((o) => o.status === "Ready").length} ready to serve`} />
          <Stat icon="bell" label="Guests waiting" value={String(requests.length)} hint="Calls and bill requests" />
          <Stat icon="bill" tone="success" label="Still to collect" value={formatMoney(due)} hint="On open tables" />
        </Stats>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 content-start gap-4">
          {owner && <Sales />}
          <Panel title="Live orders" flush action={<Button size="sm" variant="ghost" onClick={() => go("/orders")}>View all</Button>}>
            {active.length === 0 ? <p className="p-4 text-sm text-muted">No orders in progress.</p> : (
              <ul className="divide-y divide-line">
                {active.slice(0, 8).map((o) => (
                  <li key={o.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[3rem_minmax(0,1fr)_5rem_6rem_7rem]">
                    <span className="grid size-11 place-items-center rounded-md bg-low font-display font-bold">{tableNo(o.table)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
                      <span className="block font-mono text-xs text-muted">{o.number} · {clock(o.placed_at)}</span>
                    </span>
                    <span className={cx("hidden font-mono text-xs md:block", minutesSince(o.placed_at) >= 15 ? "font-semibold text-danger" : "text-muted")}>{minutesSince(o.placed_at)} min</span>
                    <span className="df-price hidden text-right text-sm md:block">{formatMoney(o.totals.total)}</span>
                    <span className="justify-self-end"><Badge tone={TONE[o.status] ?? "neutral"}>{o.status}</Badge></span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {owner && <TopDishes />}
        </div>

        <div className="grid min-w-0 content-start gap-4 max-xl:order-first md:max-xl:grid-cols-2">
          <Panel title="Needs attention" flush>
            {requests.length === 0 ? <p className="p-4 text-sm text-muted">All quiet. No one is waiting.</p> : (
              <ul className="divide-y divide-line">
                {requests.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"><Icon name={r.type === "bill" ? "bill" : "bell"} size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">Table {tableNo(r.table)}</span>
                      <span className="block text-xs text-muted">{r.type === "bill" ? "Wants the bill" : "Called a server"} · {minutesSince(r.at)} min</span>
                    </span>
                    <Button size="sm" variant="soft" onClick={() => go("/alerts")}>Open</Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Tables" action={<span className="text-xs text-muted">{busy} of {open.length} in use</span>}>
            <ul className="grid grid-cols-4 gap-2">
              {open.map((t) => {
                const bill = bills?.find((b) => b.table_id === t.id);
                const call = requests.some((r) => r.table_id === t.id);
                return (
                  <li key={t.id}>
                    <button type="button" onClick={() => go(bill ? `/bills?session=${bill.id}` : `/take-order?table=${t.id}`)}
                      title={`Table ${tableNo(t.name)}: ${call ? "waiting" : bill ? "occupied" : "free"}`}
                      className={cx("grid aspect-square w-full cursor-pointer place-items-center rounded-md border text-center transition hover:shadow-card",
                        call ? "border-accent bg-accent/30" : bill ? "border-primary bg-primary text-primary-fg" : "border-line bg-low")}>
                      <span><span className="block font-display font-bold leading-tight">{tableNo(t.name)}</span><span className="block text-[0.65rem] opacity-80">{call ? "Waiting" : bill ? "Busy" : "Free"}</span></span>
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
      <Stat icon="chart" label="Sales today" value={r ? formatMoney(r.sales) : "…"} hint={r ? `${formatMoney(r.paid.cash + r.paid.card + r.paid.online)} collected` : undefined} />
      <Stat icon="orders" tone="accent" label="Orders today" value={r ? String(r.orders) : "…"} hint={r ? `${r.cancelled} cancelled` : undefined} />
      <Stat icon="coin" tone="success" label="Average order" value={r ? formatMoney(r.average) : "…"} hint="Before refunds" />
      <Stat icon="table" tone="secondary" label="Tables occupied" value={`${busy} / ${total}`} hint={`${formatMoney(due)} still to collect`} />
    </Stats>
  );
}

function Sales() {
  const [r] = useLoad<Daily>(`/dashboard/reports/daily?date=${today()}`, 30000);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <Panel title="Sales, last 7 days">{r && <DayBars days={r.week} selected={r.date} />}</Panel>
      <Panel title="Paid today by">
        {r && <ShareBars rows={(["cash", "card", "online"] as const).map((m) => ({ label: m, value: r.paid[m], shown: formatMoney(r.paid[m]) }))} />}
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
    <Panel title="Top dishes today" action={<Button size="sm" variant="ghost" onClick={() => go("/report")}>Full report</Button>}>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {r.top.slice(0, 4).map((t) => (
          <li key={t.name} className="overflow-hidden rounded-md border border-line">
            <DishThumb dish={dishes.get(t.name)} className="aspect-[4/3] w-full rounded-none text-4xl" />
            <div className="p-2.5">
              <p className="truncate text-sm font-medium">{t.name}</p>
              <p className="flex justify-between gap-2 text-xs text-muted"><span>{t.qty} sold</span><span className="df-price text-fg">{formatMoney(t.revenue)}</span></p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
