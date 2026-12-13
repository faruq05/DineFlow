import { tr } from "@dineflow/i18n";
/**
 * MOCK assistant for staff: keyword matching over the mock orders. No AI provider is connected.
 * It only reads; changing an order goes through the same buttons and state machine as the board.
 */
import { estimateTotals, formatMoney, type MockOrder } from "@dineflow/mocks";
import type { AssistantBlock, AssistantReply } from "@dineflow/ui";

export function staffReply(prompt: string, orders: MockOrder[], go: (path: string) => void): AssistantReply {
  return { blocks: blocks(prompt, orders, go) };
}

function blocks(prompt: string, orders: MockOrder[], go: (path: string) => void): AssistantBlock[] {
  const q = prompt.toLowerCase();
  const open = orders.filter((o) => o.status !== "Completed" && o.status !== "Cancelled");
  const value = (o: MockOrder) => o.items.reduce((n, i) => n + i.qty * i.price, 0);
  const table = /\bt(?:able)?\s?(\d{1,2})\b/.exec(q);

  if (table) {
    const id = `T${table[1]}`;
    const mine = open.filter((o) => o.table === id);
    if (!mine.length) return [{ type: "text", text: `Table ${id} has no open orders.` }];
    const t = estimateTotals(mine.reduce((n, o) => n + value(o), 0));
    return [{
      type: "summary", title: `Table ${id}`,
      rows: [...mine.map((o): [string, string] => [`${o.number} · ${o.status}`, formatMoney(value(o))]), ...t.charges.map((c): [string, string] => [tr(c.name), formatMoney(c.amount)])],
      total: ["Estimated total", formatMoney(t.total)],
      actions: [{ label: tr("Open bills"), primary: true, onSelect: () => go("/bills") }],
    }];
  }

  if (/wait|oldest|late|delay|urgent|next|kitchen|order/.test(q)) {
    const waiting = open.filter((o) => o.status !== "Served").sort((a, b) => a.placedAt - b.placedAt).slice(0, 4);
    if (!waiting.length) return [{ type: "text", text: "Nothing is waiting. All open orders are served." }];
    return [{
      type: "items", title: tr("Longest waiting"),
      items: waiting.map((o) => ({
        id: o.id, title: `${o.table} · ${o.number}`, detail: o.items.map((i) => `${i.qty}× ${i.name}`).join(", "),
        meta: `${o.status} · ${Math.max(1, Math.round((Date.now() - o.placedAt) / 60000))} min`,
        action: { label: tr("View"), onSelect: () => go("/orders") },
      })),
    }];
  }

  if (/sale|total|summary|today|bill|revenue|unpaid/.test(q)) {
    return [{
      type: "summary", title: tr("Open tables"),
      rows: [["Open orders", String(open.length)], ["Tables seated", String(new Set(open.map((o) => o.table)).size)]],
      total: ["Unpaid, before charges", formatMoney(open.reduce((n, o) => n + value(o), 0))],
      actions: [{ label: tr("Open bills"), primary: true, onSelect: () => go("/bills") }],
    }];
  }

  return [
    { type: "form", title: tr("Look up a table"), submit: tr("Show bill"), fields: [{ id: "n", label: tr("Table number"), placeholder: "4", numeric: true }], toPrompt: (v) => `Table ${v.n}` },
    { type: "options", title: tr("Or try"), options: [{ label: tr("Who's waiting?"), prompt: "Who is waiting longest?" }, { label: tr("Open totals"), prompt: "Summary of unpaid bills" }] },
  ];
}
