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
  /** Taxes and charges, set up by each restaurant. See `addCharges`. */
  charges: [
    { name: "Service charge", rate_bps: 500, on: "food" },
    { name: "VAT", rate_bps: 500, on: "running" },
  ] as Charge[],
  /** Supplementary duty on food. 0 unless the restaurant sets it. */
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

export const categories = ["Starters", "Biryani & Rice", "Curries & Grill", "Burgers & Pizza", "Desserts", "Drinks"] as const;

const photo = (name: string) => `/photos/dishes/${name}.webp`;

export const menu: MenuItem[] = [
  { id: "i1", category: "Starters", name: "Chicken Wings", description: "Six wings tossed in house chilli glaze.", price: 22000, tags: ["halal", "spicy"], emoji: "🍗", image: photo("chicken-wings"), available: true, calories: 480, prepMinutes: 15 },
  { id: "i2", category: "Starters", name: "Vegetable Spring Rolls", description: "Crisp rolls with sweet chilli dip.", price: 15000, tags: ["vegetarian"], emoji: "🥟", image: photo("spring-rolls"), available: true, calories: 260, prepMinutes: 10 },
  { id: "i3", category: "Burgers & Pizza", name: "Beef Burger", description: "Grilled patty, cheddar, house pickles.", price: 45000, tags: ["halal"], emoji: "🍔", image: photo("beef-burger"), available: true, calories: 690, prepMinutes: 18,
    options: [
      { id: "patty", label: "Patty", required: true, choices: [{ id: "single", label: "Single", price: 0 }, { id: "double", label: "Double", price: 18000 }] },
      { id: "extras", label: "Extras", required: false, choices: [{ id: "egg", label: "Fried egg", price: 5000 }] },
    ] },
  { id: "i4", category: "Biryani & Rice", name: "Chicken Biryani", description: "Fragrant rice, tender chicken, raita.", price: 28000, tags: ["halal"], emoji: "🍛", image: photo("chicken-biryani"), available: true, calories: 720, prepMinutes: 20 },
  { id: "i5", category: "Burgers & Pizza", name: "Margherita Pizza", description: "Tomato, mozzarella, basil.", price: 39000, tags: ["vegetarian"], emoji: "🍕", image: photo("margherita-pizza"), available: true, calories: 640, prepMinutes: 16 },
  { id: "i6", category: "Desserts", name: "Chocolate Brownie", description: "Warm brownie with ice cream.", price: 22000, tags: ["vegetarian"], emoji: "🍫", image: photo("chocolate-brownie"), available: false, calories: 520, prepMinutes: 8 },
  { id: "i7", category: "Drinks", name: "Fresh Lime Soda", description: "Sweet, salty or mixed.", price: 9500, tags: ["vegetarian", "gluten-free"], emoji: "🍋", image: photo("lime-soda"), available: true, calories: 90, prepMinutes: 4 },
  { id: "i8", category: "Drinks", name: "Iced Tea", description: "Slow brewed, over ice.", price: 12000, tags: ["vegetarian", "gluten-free"], emoji: "🧋", image: photo("iced-tea"), available: true, calories: 110, prepMinutes: 4 },
  { id: "i9", category: "Curries & Grill", name: "Butter Chicken", description: "Charred chicken in a silky tomato butter gravy.", price: 38000, tags: ["halal"], emoji: "🍲", image: photo("butter-chicken"), available: true, calories: 640, prepMinutes: 20 },
  { id: "i10", category: "Curries & Grill", name: "Grilled Fish", description: "Catch of the day with lemon butter and greens.", price: 52000, tags: ["halal", "gluten-free"], emoji: "🐟", image: photo("grilled-fish"), available: true, calories: 430, prepMinutes: 22 },
  { id: "i11", category: "Biryani & Rice", name: "Chicken Chow Mein", description: "Egg noodles, chicken and crisp vegetables.", price: 26000, tags: ["halal"], emoji: "🍜", image: photo("chow-mein"), available: true, calories: 580, prepMinutes: 14 },
  { id: "i12", category: "Drinks", name: "Mango Lassi", description: "Ripe mango and thick yoghurt.", price: 18000, tags: ["vegetarian", "gluten-free"], emoji: "🥭", image: photo("mango-lassi"), available: true, calories: 240, prepMinutes: 5 },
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

/** One tax or charge: a share of the food price, or of the price plus the charges above it. */
export interface Charge { name: string; rate_bps: number; on: "food" | "running" }
export interface ChargeLine { name: string; rate_bps: number; amount: number }
export interface Totals { subtotal: number; charges: ChargeLine[]; total: number }

/** Estimate only; the server works out the real bill. */
export function estimateTotals(subtotal: number): Totals {
  let total = subtotal;
  const charges = restaurant.charges.map((c) => {
    const amount = Math.round(((c.on === "running" ? total : subtotal) * c.rate_bps) / 10_000);
    total += amount;
    return { name: c.name, rate_bps: c.rate_bps, amount };
  });
  return { subtotal, charges, total };
}
