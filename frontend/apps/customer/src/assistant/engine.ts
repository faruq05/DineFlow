import { tr } from "@dineflow/i18n";
import type { MenuItem } from "@dineflow/mocks";

/**
 * MOCK ASSISTANT ENGINE. A deterministic keyword matcher standing in for the future
 * `AIProvider` (NEEDS CREDENTIALS for a real model). It only ever returns *references*
 * to menu items by id: prices, totals and availability always come from the menu, never
 * from the assistant (CLAUDE.md rules 7 and 17). The menu works fully without it.
 */

export type Tag = MenuItem["tags"][number];

export interface Parsed {
  tags: Tag[];
  /** Max price in minor units. */
  maxPrice?: number;
  category?: string;
  query?: string;
}

export type Block =
  | { kind: "text"; text: string }
  | { kind: "items"; title: string; itemIds: string[] }
  | { kind: "filters"; tags: Tag[] }
  | { kind: "cart" }
  | { kind: "progress" }
  | { kind: "actions"; actions: { id: "call-waiter" | "request-bill"; label: string; icon: "bill" | "bell" }[] };

export interface Turn {
  id: number;
  role: "user" | "assistant";
  text?: string;
  parsed?: Parsed;
  blocks?: Block[];
}

const TAG_WORDS: Array<[RegExp, Tag]> = [
  [/\b(veg|vegetarian|veggie|meat[- ]?free)\b/, "vegetarian"],
  [/\b(spicy|hot|chilli|chili)\b/, "spicy"],
  [/\bhalal\b/, "halal"],
  [/\b(gluten|celiac)\b/, "gluten-free"],
];
const CAT_WORDS: Array<[RegExp, string]> = [
  [/\b(starter|appetizer|appetiser|small)s?\b/, "Starters"],
  [/\b(rice|biryani|pulao|noodle)s?\b/, "Biryani & Rice"],
  [/\b(curry|curries|grill|grilled|naan|kebab)s?\b/, "Curries & Grill"],
  [/\b(burger|pizza)s?\b/, "Burgers & Pizza"],
  [/\b(dessert|sweet|cake|chocolate)s?\b/, "Desserts"],
  [/\b(drink|beverage|juice|coffee|lemonade|thirsty)s?\b/, "Drinks"],
];

export function parse(input: string, menu: MenuItem[]): Parsed {
  const s = input.toLowerCase();
  const tags = TAG_WORDS.filter(([r]) => r.test(s)).map(([, t]) => t);
  const category = CAT_WORDS.find(([r]) => r.test(s))?.[1];
  const m = /(?:under|below|less than|within|max|upto|up to)\s*(?:bdt|tk|taka|৳)?\s*(\d{2,5})/.exec(s) ?? /(?:bdt|tk|৳)\s*(\d{2,5})/.exec(s);
  const maxPrice = m ? Number(m[1]) * 100 : undefined;
  const named = menu.find((i) => s.includes(i.name.toLowerCase()) || i.name.toLowerCase().split(" ").some((w) => w.length > 4 && s.includes(w)));
  return { tags, maxPrice, category: category && menu.some((i) => i.category === category) ? category : undefined, query: named?.name };
}

export function summarize(p: Parsed): string[] {
  const out: string[] = [];
  if (p.category) out.push(p.category);
  for (const t of p.tags) out.push(t === "vegetarian" ? "Vegetarian" : t[0]!.toUpperCase() + t.slice(1));
  if (p.maxPrice) out.push(`Under ৳${p.maxPrice / 100}`);
  if (p.query) out.push(p.query);
  return out;
}

export const welcomeBlocks: Block[] = [];

/** Build the assistant's structured reply to one request. */
export function respond(input: string, menu: MenuItem[]): { parsed: Parsed; blocks: Block[] } {
  const s = input.toLowerCase().trim();
  const parsed = parse(s, menu);

  if (/\b(bill|check|pay|payment)\b/.test(s)) {
    return { parsed, blocks: [
      { kind: "text", text: "I can ask the restaurant to bring your bill. Payment is taken by the restaurant, not here." },
      { kind: "actions", actions: [{ id: "request-bill", label: "Request the bill", icon: "bill" }] },
    ] };
  }
  if (/\b(waiter|server|staff|help me|water|napkin)\b/.test(s)) {
    return { parsed, blocks: [{ kind: "actions", actions: [{ id: "call-waiter", label: "Call a waiter", icon: "bell" }] }] };
  }
  if (/\b(status|track|progress|where'?s my|where is my|how long)\b/.test(s)) {
    return { parsed, blocks: [{ kind: "progress" }] };
  }
  if (/\b(cart|basket|my order|summary|total)\b/.test(s)) {
    return { parsed, blocks: [{ kind: "cart" }] };
  }
  if (/\b(filter|allerg|diet)\b/.test(s) && !parsed.tags.length) {
    return { parsed, blocks: [
      { kind: "text", text: "Pick what suits you and I'll filter the menu." },
      { kind: "filters", tags: ["vegetarian", "halal", "gluten-free", "spicy"] },
    ] };
  }

  const wantsPicks = /\b(recommend|suggest|popular|best|surprise|hungry|craving|anything|special)\b/.test(s);
  const hasCriteria = parsed.tags.length > 0 || parsed.maxPrice !== undefined || !!parsed.category || !!parsed.query;

  if (!hasCriteria && !wantsPicks) {
    return { parsed, blocks: [
      { kind: "text", text: "I can suggest dishes, filter by diet or budget, show your cart, or call a waiter. Try “spicy under 600”." },
    ] };
  }

  let pool = menu.filter((i) => i.available);
  if (parsed.query) pool = pool.filter((i) => i.name === parsed.query);
  else {
    if (parsed.category) pool = pool.filter((i) => i.category === parsed.category);
    if (parsed.tags.length) pool = pool.filter((i) => parsed.tags.every((t) => i.tags.includes(t)));
    if (parsed.maxPrice !== undefined) pool = pool.filter((i) => i.price <= parsed.maxPrice!);
  }
  const soldOut = menu.filter((i) => !i.available && (parsed.category ? i.category === parsed.category : false) && parsed.tags.every((t) => i.tags.includes(t)));

  if (pool.length === 0) {
    return { parsed, blocks: [
      { kind: "text", text: "Nothing matches all of that right now. Try loosening a filter." },
      { kind: "filters", tags: parsed.tags.length ? parsed.tags : ["vegetarian", "halal"] },
    ] };
  }
  const blocks: Block[] = [{ kind: "items", title: wantsPicks && !hasCriteria ? "Popular right now" : `${pool.length} match${pool.length > 1 ? "es" : ""}`, itemIds: pool.slice(0, 5).map((i) => i.id) }];
  if (soldOut.length) blocks.push({ kind: "text", text: tr("{0} is sold out today.", soldOut.map((i) => i.name).join(", ")) });
  blocks.push({ kind: "text", text: "Prices are estimates. The restaurant confirms the final total." });
  return { parsed, blocks };
}
