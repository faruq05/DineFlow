import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Button, Card, cx } from "@dineflow/ui";
import type { Bill, ServiceRequest, Table } from "../api";
import { Empty, PageHeader, Pills, Stat, Stats, minutesSince, tableNo, useLoad } from "../kit";

type State = "free" | "new" | "cooking" | "served" | "paid" | "bill";
const LOOK: Record<State, { label: string; tone: "neutral" | "primary" | "warning" | "success" | "secondary" | "accent"; card: string }> = {
  free: { label: "Available", tone: "secondary", card: "" },
  new: { label: "New order", tone: "primary", card: "border-primary" },
  cooking: { label: "Preparing", tone: "warning", card: "border-warning" },
  served: { label: "Served", tone: "neutral", card: "" },
  paid: { label: "Paid", tone: "success", card: "border-success" },
  bill: { label: "Bill requested", tone: "accent", card: "border-accent" },
};

function stateOf(bill: Bill | undefined, calls: ServiceRequest[]): State {
  if (calls.some((c) => c.type === "bill")) return "bill";
  if (!bill) return "free";
  if (bill.orders.some((o) => o.status === "New")) return "new";
  if (bill.orders.some((o) => ["Accepted", "Preparing", "Ready"].includes(o.status))) return "cooking";
  return bill.totals.due === 0 ? "paid" : "served";
}

export function Floor() {
  const go = useNavigate();
  const [tables] = useLoad<Table[]>("/dashboard/tables", 15000);
  const [bills] = useLoad<Bill[]>("/dashboard/bills", 5000);
  const [calls] = useLoad<ServiceRequest[]>("/dashboard/requests", 5000);
  const [area, setArea] = useState("");

  const all = (tables ?? []).filter((t) => t.is_active).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const areas = [...new Set(all.map((t) => t.area).filter((a): a is string => !!a))];
  const shown = all.filter((t) => !area || t.area === area);
  const busy = all.filter((t) => bills?.some((b) => b.table_id === t.id)).length;

  return (
    <section>
      <PageHeader title="Table floor" subtitle={`${busy} of ${all.length} tables occupied · updates live`}
        action={<div className="sm:hidden"><Button onClick={() => go("/take-order")}>+ New order</Button></div>} />
      <Stats>
        <Stat icon="table" tone="secondary" label="Free tables" value={String(all.length - busy)} hint={`${all.filter((t) => !bills?.some((b) => b.table_id === t.id)).reduce((n, t) => n + (t.capacity ?? 0), 0)} seats open`} />
        <Stat icon="users" label="Occupied" value={String(busy)} hint={`of ${all.length} tables`} />
        <Stat icon="bell" tone="accent" label="Guests waiting" value={String(calls?.length ?? 0)} hint="Calls and bill requests" />
        <Stat icon="bill" tone="success" label="Still to collect" value={formatMoney((bills ?? []).reduce((n, b) => n + b.totals.due, 0))} hint="On open tables" />
      </Stats>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Pills label="Areas" value={area} onChange={setArea}
          items={[{ value: "", label: "All areas", count: all.length }, ...areas.map((a) => ({ value: a, label: a, count: all.filter((t) => t.area === a).length }))]} />
      </div>
      {tables && all.length === 0 && <Empty icon="table">No tables yet. Add them under QR management.</Empty>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
        {shown.map((t) => {
          const bill = bills?.find((b) => b.table_id === t.id);
          const mine = calls?.filter((c) => c.table_id === t.id) ?? [];
          const state = stateOf(bill, mine);
          const look = LOOK[state];
          return (
            <Card key={t.id} className={cx("flex flex-col gap-3 border-t-4 p-3 sm:p-4", state === "free" ? "border-t-secondary/45" : "border-t-primary", look.card)}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted">{t.area ?? "Dining room"}</p>
                  <h2 className="text-xl">Table {tableNo(t.name)}</h2>
                </div>
                <Badge tone={look.tone}>{look.label}</Badge>
              </div>
              {mine.some((c) => c.type === "call_server") && <p className="rounded-md bg-primary/12 px-3 py-1.5 text-xs font-medium text-primary">Calling a server</p>}
              <div className="flex flex-1 flex-wrap items-end justify-between gap-x-2 text-sm">
                <span className="text-muted">{bill ? `${bill.orders.length} ${bill.orders.length === 1 ? "order" : "orders"} · ${minutesSince(bill.opened_at)} min` : `${t.capacity ?? "–"} seats`}</span>
                {bill && <span className="df-price text-lg">{formatMoney(bill.totals.total)}{bill.totals.due === 0 && <span className="ml-1.5 font-sans text-xs font-medium text-success">paid</span>}</span>}
              </div>
              {bill ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button size="sm" variant="outline" onClick={() => go(`/take-order?table=${t.id}`)}>Add items</Button>
                  <Button size="sm" variant={state === "bill" ? "primary" : "secondary"} onClick={() => go(`/bills?session=${bill.id}`)}>{bill.totals.due === 0 ? "Close table" : "Settle"}</Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => go(`/take-order?table=${t.id}`)}>Seat and order</Button>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}
