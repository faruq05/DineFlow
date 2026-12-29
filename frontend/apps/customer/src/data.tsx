import { createContext, useContext } from "react";
import { restaurant, type MenuItem, type Charge } from "@dineflow/mocks";
import type { ThemePatch } from "@dineflow/theme";
import { api } from "./api";
import { getLang, localeFor, setDefaultLang } from "@dineflow/i18n";

export interface Profile { branch: string | null; address: string | null; hours: string | null; tagline: string | null; tagline_bn?: string | null }

export interface MenuData {
  /** From the table's QR link. */
  token: string;
  tableName: string;
  area: string | null;
  capacity: number | null;
  profile: Profile;
  /** True while only the test payment gateway exists. */
  testPayments: boolean;
  /** True where a one-time code confirms the guest's phone before ordering. */
  otpRequired: boolean;
  /** False where the restaurant only takes money at the table. */
  onlinePayments: boolean;
  menu: MenuItem[];
  categories: string[];
  theme: ThemePatch | null;
}

const Ctx = createContext<MenuData | null>(null);
export const MenuProvider = Ctx.Provider;
export function useMenu(): MenuData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMenu must be used inside <MenuProvider>");
  return v;
}

export const tokenFromPath = (path: string) => /^\/t\/([a-f0-9]{64})\/?$/.exec(path)?.[1] ?? null;

interface ApiTable {
  table: { name: string; area: string | null; capacity: number | null };
  restaurant: { name: string; currency: string; locale: string; charges: Charge[]; theme: ThemePatch | null } & Profile;
  test_payments: boolean;
  online_payments: boolean;
  otp_required: boolean;
}
interface ApiMenu {
  categories: { name: string; name_bn: string | null; items: {
    id: string; name: string; name_bn: string | null; description: string; description_bn?: string | null; price: number; available: boolean; emoji: string | null;
    tags: string[]; image_url: string | null; calories: number | null; prep_minutes: number | null;
    allergens: string[]; was?: number | null; offer?: { percent: number; label: string | null } | null;
    special?: boolean; popular?: boolean; recommended?: boolean; ingredients?: string[]; spice_level?: MenuItem["spiceLevel"] | null; dietary?: string[]; selling_point?: string | null;
    includes?: { name: string; name_bn: string | null; qty: number }[]; allergens_missing?: boolean;
    options: { id: string; label: string; min: number; max: number | null; price_mode: "add" | "base"; choices: { id: string; label: string; price_minor: number }[] }[];
  }[] }[];
}

/** The API's menu in the shape the screens use, in the guest's language. */
function toMenu(data: ApiMenu): Pick<MenuData, "categories" | "menu"> {
  const local = (en: string, bangla: string | null | undefined) => (getLang() === "bn" && bangla ? bangla : en);
  return {
    categories: data.categories.filter((c) => c.items.length).map((c) => local(c.name, c.name_bn)),
  menu: data.categories.flatMap((c) => c.items.map((i): MenuItem => ({
    id: i.id, category: local(c.name, c.name_bn), name: local(i.name, i.name_bn), description: local(i.description, i.description_bn), price: i.price, available: i.available,
    tags: i.tags as MenuItem["tags"], emoji: i.emoji || "🍽️",
    // Uploaded photos are served by the API host; go through the same-origin proxy so phones can load them.
    image: i.image_url ? i.image_url.replace(/^https?:\/\/[^/]+(?=\/storage\/)/, "") : undefined,
    calories: i.calories ?? undefined, prepMinutes: i.prep_minutes ?? undefined,
    allergens: i.allergens,
    was: i.was ?? undefined, offer: i.offer ?? undefined, special: i.special, popular: i.popular, recommended: i.recommended,
    ingredients: i.ingredients, spiceLevel: i.spice_level ?? undefined, dietary: i.dietary, sellingPoint: i.selling_point ?? undefined,
    includes: i.includes?.map((x) => ({ name: local(x.name, x.name_bn), qty: x.qty })), allergensMissing: i.allergens_missing,
    options: i.options.map((o) => ({ id: o.id, label: o.label, min: o.min, max: o.max, priceMode: o.price_mode, choices: o.choices.map((ch) => ({ id: ch.id, label: ch.label, price: ch.price_minor })) })),
  }))),
  };
}

export async function loadMenu(token: string): Promise<MenuData> {
  const [info, data] = await Promise.all([api<ApiTable>(`/t/${token}`), api<ApiMenu>(`/t/${token}/menu`)]);
  const r = info.restaurant;
  setDefaultLang(r.locale);
  // Money formatting and cart estimates read this object; fill it from the restaurant's own settings.
  Object.assign(restaurant, {
    name: r.name, currency: r.currency, locale: localeFor(), branch: r.branch ?? "",
    charges: r.charges,
  });
  return {
    token,
    tableName: info.table.name,
    area: info.table.area,
    capacity: info.table.capacity,
    profile: { branch: r.branch, address: r.address, hours: r.hours, tagline: (getLang() === "bn" && r.tagline_bn) || r.tagline },
    testPayments: info.test_payments,
    onlinePayments: info.online_payments,
    otpRequired: info.otp_required,
    theme: r.theme,
    ...toMenu(data),
  };
}
