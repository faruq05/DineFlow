/**
 * MOCK DATA. Stands in for the /api/v1 backend until the Menu, Ordering and Billing
 * modules exist. Prices are integer minor units (poisha); totals shown in the UI are
 * estimates, the server's total is final (CLAUDE.md rule 7). Replace with api-client.
 */

export type OrderStatus = "New" | "Accepted" | "Preparing" | "Ready" | "Served" | "Completed" | "Cancelled";
export type PaymentStatus = "Unpaid" | "Pending" | "Paid" | "Partially Paid" | "Failed" | "Refunded";
/** One dish on an order, as the kitchen sees it. */
export type DishStatus = "Pending" | "Preparing" | "Ready" | "Served";
/** How many units of a dish have reached each stage (cumulative: ready includes served). */
export interface DishProgress { qty: number; preparing: number; ready: number; served: number }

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
  options?: OptionGroup[];
  /** Names of the allergens the restaurant lists for this dish. */
  allergens?: string[];
  /** The price before today's offer; `price` is what is charged. */
  was?: number;
  offer?: { percent: number; label: string | null };
  special?: boolean;
  popular?: boolean;
  recommended?: boolean;
  ingredients?: string[];
  spiceLevel?: "none" | "mild" | "medium" | "hot";
  dietary?: string[];
  sellingPoint?: string;
  /** What a combo is made of. */
  includes?: { name: string; qty: number }[];
  /** Nothing is recorded about allergens and nobody has checked. */
  allergensMissing?: boolean;
}

/** Sizes ("base": the pick replaces the dish price) or add-ons ("add"), with how many a guest may pick. */
export interface OptionGroup {
  id: string; label: string; min: number; max: number | null; priceMode: "add" | "base";
  choices: { id: string; label: string; price: number }[];
}
export type Picks = Record<string, string[]>;

/** Estimate only, like the other sums here: the server prices the order. */
export function dishPrice(base: number, groups: OptionGroup[], picks: Picks): number {
  // Until a size is picked, show the cheapest one rather than the unused dish price.
  const start = groups.some((g) => g.priceMode === "base" && !picks[g.id]?.length) ? startingPrice({ price: base, options: groups }).price : base;
  return groups.reduce((total, g) => g.choices.reduce((sum, c) => {
    if (!picks[g.id]?.includes(c.id)) return sum;
    return g.priceMode === "base" ? sum - base + c.price : sum + c.price;
  }, total), start);
}

/** The lowest price a dish can be ordered at, and whether it differs by size. */
export function startingPrice(item: { price: number; options?: OptionGroup[] }) {
  const sizes = item.options?.find((g) => g.priceMode === "base");
  return sizes ? { price: Math.min(...sizes.choices.map((c) => c.price)), from: sizes.choices.length > 1 } : { price: item.price, from: false };
}

/** The first group that still needs a pick. */
export const missingGroup = (groups: OptionGroup[], picks: Picks) => groups.find((g) => (picks[g.id]?.length ?? 0) < g.min);

export function togglePick(picks: Picks, group: OptionGroup, choice: string): Picks {
  const now = picks[group.id] ?? [];
  let next: string[];
  if (now.includes(choice)) next = group.min === 1 && group.max === 1 ? now : now.filter((c) => c !== choice);
  else if (group.max === 1) next = [choice];
  else next = group.max !== null && now.length >= group.max ? now : [...now, choice];
  return { ...picks, [group.id]: next };
}

export const categories = ["Starters", "Biryani & Rice", "Curries & Grill", "Burgers & Pizza", "Desserts", "Drinks"] as const;

const photo = (name: string) => `/photos/dishes/${name}.webp`;

export const menu: MenuItem[] = [
  { id: "i1", category: "Starters", name: "Chicken Wings", description: "Six wings tossed in house chilli glaze.", price: 22000, tags: ["halal", "spicy"], emoji: "🍗", image: photo("chicken-wings"), available: true, calories: 480, prepMinutes: 15 },
  { id: "i2", category: "Starters", name: "Vegetable Spring Rolls", description: "Crisp rolls with sweet chilli dip.", price: 15000, tags: ["vegetarian"], emoji: "🥟", image: photo("spring-rolls"), available: true, calories: 260, prepMinutes: 10 },
  { id: "i3", category: "Burgers & Pizza", name: "Beef Burger", description: "Grilled patty, cheddar, house pickles.", price: 45000, tags: ["halal"], emoji: "🍔", image: photo("beef-burger"), available: true, allergens: ["Gluten", "Milk", "Eggs"], calories: 690, prepMinutes: 18,
    options: [
      { id: "patty", label: "Patty", min: 1, max: 1, priceMode: "add", choices: [{ id: "single", label: "Single", price: 0 }, { id: "double", label: "Double", price: 18000 }] },
      { id: "extras", label: "Extras", min: 0, max: null, priceMode: "add", choices: [{ id: "egg", label: "Fried egg", price: 5000 }] },
    ] },
  { id: "i4", category: "Biryani & Rice", name: "Chicken Biryani", description: "Fragrant rice, tender chicken, raita.", price: 28000, tags: ["halal"], emoji: "🍛", image: photo("chicken-biryani"), available: true, calories: 720, prepMinutes: 20 },
  { id: "i5", category: "Burgers & Pizza", name: "Margherita Pizza", description: "Tomato, mozzarella, basil.", price: 39000, tags: ["vegetarian"], emoji: "🍕", image: photo("margherita-pizza"), available: true, allergens: ["Gluten", "Milk"], calories: 640, prepMinutes: 16 },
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
export interface Totals { subtotal: number; discount?: number; charges: ChargeLine[]; total: number }

/** Estimate only; the server works out the real bill. */
export function estimateTotals(subtotal: number): Totals {
  return addCharges(subtotal, restaurant.charges);
}

/** The same maths as the server's BillCalculator, for estimates and previews. */
export function addCharges(subtotal: number, lines: Charge[]): Totals {
  let total = subtotal;
  const charges = lines.map((c) => {
    const amount = Math.round(((c.on === "running" ? total : subtotal) * c.rate_bps) / 10_000);
    total += amount;
    return { name: c.name, rate_bps: c.rate_bps, amount };
  });
  return { subtotal, charges, total };
}
