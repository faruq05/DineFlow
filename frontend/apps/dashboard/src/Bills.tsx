import { Badge, Card } from "@dineflow/ui";
import { estimateTotals, formatMoney, type MockOrder } from "@dineflow/mocks";

export function Bills({ orders }: { orders: MockOrder[] }) {
  const open = orders.filter((o) => o.status !== "Cancelled" && o.status !== "Completed");
  const tables = [...new Set(open.map((o) => o.table))];

  return (
    <section aria-labelledby="bills-h">
      <h1 id="bills-h" className="text-2xl">Running bills</h1>
      <p className="mb-6 text-sm text-muted">Running totals for open tables. Recording cash and closing a table arrive in the next stage.</p>
      {tables.length === 0 && <p className="py-12 text-center text-sm text-muted">No open tables.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tables.map((t) => {
          const os = open.filter((o) => o.table === t);
          const sub = os.flatMap((o) => o.items).reduce((n, i) => n + i.qty * i.price, 0);
          const totals = estimateTotals(sub);
          return (
            <Card key={t} className="grid gap-3 p-4">
              <div className="flex items-center justify-between"><h2 className="text-lg">Table {t}</h2><Badge tone="warning">Unpaid</Badge></div>
              <ul className="grid gap-1 text-sm">
                {os.flatMap((o) => o.items.map((i, k) => (
                  <li key={o.id + k} className="flex justify-between"><span>{i.qty}× {i.name}</span><span className="text-muted">{formatMoney(i.qty * i.price)}</span></li>
                )))}
              </ul>
              <dl className="grid gap-1 border-t border-line pt-3 text-sm text-muted">
                <div className="flex justify-between"><dt>Service charge</dt><dd>{formatMoney(totals.service)}</dd></div>
                <div className="flex justify-between"><dt>Tax</dt><dd>{formatMoney(totals.tax)}</dd></div>
                <div className="flex justify-between text-base font-semibold text-fg"><dt>Estimated total</dt><dd>{formatMoney(totals.total)}</dd></div>
              </dl>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
