/**
 * MOCK assistant for the diner app: keyword matching over the mock menu. No AI provider is
 * connected (AI is deferred, CLAUDE.md §1). A real provider replaces this behind `AssistantRespond`.
 */
import { estimateTotals, formatMoney, orderFlow, type MenuItem, type OrderStatus } from "@dineflow/mocks";

export interface DinerContext {
  menu: MenuItem[];
  cart: { name: string; qty: number; unit: number }[];
  order: { number: string; status: OrderStatus } | null;
}

export type Reply =
  | { kind: "picks"; title: string; items: MenuItem[] }
  | { kind: "cart"; rows: [string, string][]; total: string }
  | { kind: "order"; number: string; steps: string[]; current: number }
  | { kind: "budget" }
  | { kind: "waiter" }
  | { kind: "help"; lead: string }
  | { kind: "text"; text: string };

const DIETS: Array<[RegExp, MenuItem["tags"][number], string]> = [
  [/\bveg(etarian|gie)?\b/, "vegetarian", "Vegetarian dishes"],
  [/\bhalal\b/, "halal", "Halal dishes"],
  [/\bspic(y|e)\b|\bhot food\b/, "spicy", "Something spicy"],
  [/gluten/, "gluten-free", "Gluten-free dishes"],
];

const COURSES: Array<[RegExp, string]> = [
  [/starter|appetiser|appetizer/, "Starters"],
  [/\bmains?\b|meal|hungry|lunch|dinner/, "Mains"],
  [/dessert|sweet/, "Desserts"],
  [/drink|thirsty|coffee|juice|beverage/, "Drinks"],
];

export function replyTo(prompt: string, ctx: DinerContext): Reply {
  const q = prompt.toLowerCase();
  const inStock = ctx.menu.filter((m) => m.available);

  // Safety first: never guess about allergens.
  if (/allerg|peanut|\bnuts?\b|lactose|dairy|shellfish/.test(q)) {
    return { kind: "text", text: "I can't confirm allergens. Please tell a member of staff before you order so the kitchen can check." };
  }
  if (/waiter|staff|help me|bill|pay/.test(q)) return { kind: "waiter" };
  if (/status|where.*(order|food)|track|how long/.test(q)) {
    if (!ctx.order) return { kind: "text", text: "You haven't placed an order yet. Once you do, you can follow it here." };
    const steps = orderFlow.slice(0, 5);
    return { kind: "order", number: ctx.order.number, steps, current: steps.indexOf(ctx.order.status) };
  }
  if (/cart|basket|total|so far/.test(q)) {
    if (!ctx.cart.length) return { kind: "text", text: "Your cart is empty. Ask me for a recommendation to get started." };
    const t = estimateTotals(ctx.cart.reduce((n, l) => n + l.qty * l.unit, 0));
    return {
      kind: "cart",
      rows: [
        ...ctx.cart.map((l): [string, string] => [`${l.qty}× ${l.name}`, formatMoney(l.qty * l.unit)]),
        ["Service charge", formatMoney(t.service)],
        ["Tax", formatMoney(t.tax)],
      ],
      total: formatMoney(t.total),
    };
  }

  const budget = /(?:under|below|within|less than|budget)\D*(\d{2,6})/.exec(q);
  if (budget) {
    const max = Number(budget[1]) * 100;
    const items = inStock.filter((m) => m.price <= max).sort((a, b) => b.price - a.price).slice(0, 4);
    return items.length ? { kind: "picks", title: `Up to ${formatMoney(max)}`, items } : { kind: "text", text: `Nothing on the menu is ${formatMoney(max)} or less.` };
  }
  if (/budget|cheap|price/.test(q)) return { kind: "budget" };

  for (const [re, tag, title] of DIETS) {
    if (re.test(q)) return { kind: "picks", title, items: inStock.filter((m) => m.tags.includes(tag)) };
  }

  const named = ctx.menu.filter((m) => m.name.toLowerCase().split(" ").some((w) => w.length > 3 && q.includes(w)));
  if (named.length) return { kind: "picks", title: "From the menu", items: named };

  for (const [re, category] of COURSES) {
    if (re.test(q)) return { kind: "picks", title: category, items: inStock.filter((m) => m.category === category) };
  }
  if (/recommend|suggest|popular|best|surprise|what should/.test(q)) {
    const items = ["Mains", "Starters", "Drinks"].flatMap((c) => inStock.filter((m) => m.category === c).slice(0, 1));
    return { kind: "picks", title: "You might like", items };
  }
  return { kind: "help", lead: /^(hi|hello|hey|salam)/.test(q) ? "Hello! What are you in the mood for?" : "I'm a demo and didn't catch that. Try one of these." };
}
