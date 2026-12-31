import { addCharges, formatMoney, type Totals } from "@dineflow/mocks";

/** The sample restaurant used in every demo here: a slice of the demo menu that ships with DineFlow. Prices in poisha. */
export interface Dish { slug: string; name: string; price: number; about: string; category: string; ingredients: string[]; spice: "none" | "mild" | "medium" | "hot"; diet: string[]; allergens?: string[] }
export const DISHES: Dish[] = [
  { slug: "chicken-wings", name: "Chicken Wings", price: 22000, about: "Six wings tossed in house chilli glaze.", category: "Starters", ingredients: ["chicken", "chilli glaze", "garlic"], spice: "hot", diet: ["halal"] },
  { slug: "spring-rolls", name: "Vegetable Spring Rolls", price: 15000, about: "Crisp rolls with sweet chilli dip.", category: "Starters", ingredients: ["cabbage", "carrot", "spring roll pastry", "sweet chilli dip"], spice: "mild", diet: ["vegetarian"] },
  { slug: "kacchi-biryani", name: "Kacchi Biryani", price: 42000, about: "Slow dum mutton, potato and saffron rice.", category: "Mains", ingredients: ["basmati rice", "mutton", "potato", "saffron", "spices"], spice: "medium", diet: ["halal"] },
  { slug: "butter-chicken", name: "Butter Chicken", price: 38000, about: "Charred chicken in a silky tomato butter gravy.", category: "Mains", ingredients: ["chicken", "tomato", "butter", "cream", "spices"], spice: "mild", diet: ["halal"] },
  { slug: "vegetable-pulao", name: "Vegetable Pulao", price: 22000, about: "Seasonal vegetables in ghee rice.", category: "Mains", ingredients: ["rice", "seasonal vegetables", "ghee"], spice: "mild", diet: ["vegetarian"] },
  { slug: "margherita-pizza", name: "Margherita Pizza", price: 39000, about: "Tomato, mozzarella, basil.", category: "Mains", ingredients: ["pizza dough", "tomato", "mozzarella", "basil"], spice: "none", diet: ["vegetarian"], allergens: ["gluten", "milk"] },
  { slug: "chocolate-brownie", name: "Chocolate Brownie", price: 22000, about: "Warm brownie with ice cream.", category: "Sweet", ingredients: ["chocolate", "flour", "butter", "egg", "ice cream"], spice: "none", diet: ["vegetarian"] },
  { slug: "mango-lassi", name: "Mango Lassi", price: 18000, about: "Ripe mango and thick yoghurt.", category: "Drinks", ingredients: ["mango", "yoghurt", "sugar"], spice: "none", diet: ["vegetarian", "gluten-free"] },
  { slug: "lime-soda", name: "Fresh Lime Soda", price: 9500, about: "Sweet, salty or mixed.", category: "Drinks", ingredients: ["lime", "soda water", "sugar or salt"], spice: "none", diet: ["vegetarian", "gluten-free"] },
];
export const dish = (slug: string): Dish => DISHES.find((d) => d.slug === slug) ?? DISHES[0]!;
export const taka = (minor: number) => formatMoney(minor, "BDT", "en-BD");

export type Cart = Record<string, number>;
export const cartLines = (cart: Cart) => Object.entries(cart).filter(([, n]) => n > 0).map(([slug, qty]) => ({ dish: dish(slug), qty }));
export const SAMPLE_CHARGES = [{ name: "Service charge", rate_bps: 500, on: "food" as const }, { name: "VAT", rate_bps: 500, on: "running" as const }];
export const cartTotals = (cart: Cart): Totals => addCharges(cartLines(cart).reduce((s, l) => s + l.dish.price * l.qty, 0), SAMPLE_CHARGES);

/** One prepared exchange. Replies say only what the sample menu above records, as the real assistant must. */
export interface Exchange { id: string; ask: string; reply: string; show: string[]; add?: Cart; next: string[] }
export const EXCHANGES: Exchange[] = [
  { id: "spicy", ask: "I want something spicy and filling", reply: "Kacchi Biryani is a good match: slow-cooked mutton, potato and saffron rice, medium spicy. If you want more heat, Chicken Wings are the hottest dish on this menu.", show: ["kacchi-biryani", "chicken-wings"], next: ["add-lassi", "ingredients", "veg"] },
  { id: "veg", ask: "Suggest a vegetarian main", reply: "Two mains are marked vegetarian: Vegetable Pulao, mild rice with seasonal vegetables in ghee, and Margherita Pizza with tomato, mozzarella and basil.", show: ["vegetable-pulao", "margherita-pizza"], next: ["allergy", "add-lassi", "sweet"] },
  { id: "ingredients", ask: "What is in the Butter Chicken?", reply: "The restaurant lists chicken, tomato, butter, cream and spices. It is mild.", show: ["butter-chicken"], next: ["spicy", "add-lassi", "sweet"] },
  { id: "allergy", ask: "Does the pizza contain milk?", reply: "Yes. The restaurant lists gluten and milk for Margherita Pizza. If you have an allergy, please tell a member of staff before you order.", show: [], next: ["veg", "sweet", "add-lassi"] },
  { id: "add-lassi", ask: "Add two mango lassi", reply: "Done. I added 2 Mango Lassi to your cart.", show: [], add: { "mango-lassi": 2 }, next: ["sweet", "spicy", "ingredients"] },
  { id: "sweet", ask: "Anything sweet to finish?", reply: "There is a warm Chocolate Brownie served with ice cream.", show: ["chocolate-brownie"], next: ["add-lassi", "veg", "ingredients"] },
];
export const exchange = (id: string) => EXCHANGES.find((e) => e.id === id) ?? EXCHANGES[0]!;
