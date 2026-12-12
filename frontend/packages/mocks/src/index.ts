/**
 * MOCK DATA. Stands in for the /api/v1 backend until the Menu, Ordering and Billing
 * modules exist. Prices are integer minor units (poisha); totals shown in the UI are
 * estimates, the server's total is final (CLAUDE.md rule 7). Replace with api-client.
 */

export type OrderStatus = "New" | "Accepted" | "Preparing" | "Ready" | "Served" | "Completed" | "Cancelled";
export type PaymentStatus = "Unpaid" | "Pending" | "Paid" | "Partially Paid" | "Failed" | "Refunded";

export const restaurant = {
  name: "The Urban Plate",
  currency: "BDT",
  locale: "en-BD",
  timezone: "Asia/Dhaka",
  branch: "Gulshan",
  /** Settings come from config, never hardcoded in logic. Basis points. */
  taxBps: 500,
  serviceChargeBps: 500,
  /** Supplementary duty on food. 0 unless the restaurant sets it. */
  dutyBps: 0,
};

export interface MenuItem {
  id: string;
  category: string;
  name: string;
  description: string;
  price: number;
  tags: Array<"vegetarian" | "spicy" | "halal" | "gluten-free">;
  emoji: string;
  image?: string;
  available: boolean;
  calories?: number;
  prepMinutes?: number;
  options?: { id: string; label: string; required: boolean; choices: { id: string; label: string; price: number }[] }[];
}

export const categories = ["Starters", "Mains", "Desserts", "Drinks"] as const;

export const menu: MenuItem[] = [
  { id: "i1", category: "Starters", name: "Crispy Calamari", description: "Lightly dusted, lemon aioli.", price: 45000, tags: ["halal"], emoji: "🦑", available: true },
  { id: "i2", category: "Starters", name: "Garden Bruschetta", description: "Tomato, basil, whipped feta on sourdough.", price: 32000, tags: ["vegetarian"], emoji: "🥖", available: true },
  { id: "i3", category: "Mains", name: "Smoked Beef Burger", description: "Aged cheddar, house pickles, brioche.", price: 69000, tags: ["halal"], emoji: "🍔", available: true,
    options: [
      { id: "doneness", label: "Patty", required: true, choices: [{ id: "single", label: "Single", price: 0 }, { id: "double", label: "Double", price: 18000 }] },
      { id: "extras", label: "Extras", required: false, choices: [{ id: "bacon", label: "Beef bacon", price: 8000 }, { id: "egg", label: "Fried egg", price: 5000 }] },
    ] },
  { id: "i4", category: "Mains", name: "Chicken Tikka Pasta", description: "Creamy tomato sauce, charred tikka, fresh herbs.", price: 58000, tags: ["halal", "spicy"], emoji: "🍝", available: true },
  { id: "i5", category: "Mains", name: "Wild Mushroom Risotto", description: "Arborio rice, parmesan, truffle oil.", price: 62000, tags: ["vegetarian", "gluten-free"], emoji: "🍄", available: true },
  { id: "i6", category: "Desserts", name: "Molten Chocolate Cake", description: "Warm centre, vanilla bean ice cream.", price: 38000, tags: ["vegetarian"], emoji: "🍫", available: false },
  { id: "i7", category: "Drinks", name: "Mint Lemonade", description: "Fresh-pressed, lightly sweet.", price: 18000, tags: ["vegetarian", "gluten-free"], emoji: "🍋", available: true },
  { id: "i8", category: "Drinks", name: "Cold Coffee", description: "Slow-brewed, milk, ice.", price: 22000, tags: ["vegetarian"], emoji: "🧋", available: true },
];

export const orderFlow: OrderStatus[] = ["New", "Accepted", "Preparing", "Ready", "Served", "Completed"];

/** Legal transitions, mirroring FUNCTIONAL_FLOWS §3. The real state machine lives on the backend. */
export const transitions: Record<OrderStatus, OrderStatus[]> = {
  New: ["Accepted", "Cancelled"],
  Accepted: ["Preparing", "Cancelled"],
  Preparing: ["Ready", "Cancelled"],
  Ready: ["Served"],
  Served: ["Completed"],
  Completed: [],
  Cancelled: [],
};

export interface MockOrder {
  id: string;
  number: string;
  table: string;
  status: OrderStatus;
  payment: PaymentStatus;
  placedAt: number;
  items: { name: string; qty: number; price: number; note?: string }[];
}

const mins = (n: number) => Date.now() - n * 60_000;

export const seedOrders: MockOrder[] = [
  { id: "o1", number: "#1042", table: "T4", status: "New", payment: "Unpaid", placedAt: mins(1), items: [{ name: "Smoked Beef Burger", qty: 2, price: 69000, note: "No pickles" }, { name: "Mint Lemonade", qty: 2, price: 18000 }] },
  { id: "o2", number: "#1041", table: "T7", status: "Preparing", payment: "Unpaid", placedAt: mins(9), items: [{ name: "Wild Mushroom Risotto", qty: 1, price: 62000 }, { name: "Garden Bruschetta", qty: 1, price: 32000 }] },
  { id: "o3", number: "#1040", table: "T2", status: "Ready", payment: "Unpaid", placedAt: mins(16), items: [{ name: "Chicken Tikka Pasta", qty: 1, price: 58000 }, { name: "Cold Coffee", qty: 1, price: 22000 }] },
  { id: "o4", number: "#1039", table: "T4", status: "Accepted", payment: "Unpaid", placedAt: mins(3), items: [{ name: "Crispy Calamari", qty: 1, price: 45000 }] },
];

export const tables = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"];

/** Minor units → "৳1,250" style string. Display only. */
export function formatMoney(minor: number, currency = restaurant.currency, locale = restaurant.locale): string {
  const major = minor / 100;
  return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: major % 1 ? 2 : 0 }).format(major);
}

/** Estimate only. Same basis-point rounding the backend will use is NOT implied. */
export function estimateTotals(subtotal: number) {
  const service = Math.round((subtotal * restaurant.serviceChargeBps) / 10_000);
  const duty = Math.round((subtotal * restaurant.dutyBps) / 10_000);
  const tax = Math.round(((subtotal + service + duty) * restaurant.taxBps) / 10_000);
  return { subtotal, service, duty, tax, total: subtotal + service + duty + tax };
}
