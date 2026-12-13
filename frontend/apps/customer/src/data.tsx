import { createContext, useContext } from "react";
import { categories, menu, restaurant, type MenuItem, type Charge } from "@dineflow/mocks";
import type { ThemePatch } from "@dineflow/theme";
import { api } from "./api";
import { getLang, localeFor, setDefaultLang } from "@dineflow/i18n";

export interface Profile { branch: string | null; address: string | null; hours: string | null; tagline: string | null }

export interface MenuData {
  /** null = demo preview (no QR scanned): sample menu, ordering disabled. */
  token: string | null;
  tableName: string;
  area: string | null;
  capacity: number | null;
  profile: Profile;
  /** True while only the test payment gateway exists. */
  testPayments: boolean;
  /** False where the restaurant only takes money at the table. */
  onlinePayments: boolean;
  menu: MenuItem[];
  categories: string[];
  theme: ThemePatch | null;
}

export const demoData: MenuData = {
  token: null, tableName: "Demo", area: "Preview", capacity: 4, testPayments: true, onlinePayments: true,
  profile: { branch: restaurant.branch, address: "Sample address", hours: "11:00 AM – 11:00 PM", tagline: "Cooked to order, served at your table." },
  menu, categories: [...categories], theme: null,
};

const Ctx = createContext<MenuData>(demoData);
export const MenuProvider = Ctx.Provider;
export const useMenu = () => useContext(Ctx);

export const slugFromPath = (path: string) => /^\/r\/([a-z0-9-]+)\/?$/.exec(path)?.[1] ?? null;
export const tokenFromPath = (path: string) => /^\/t\/([a-f0-9]{64})\/?$/.exec(path)?.[1] ?? null;

interface ApiTable {
  table: { name: string; area: string | null; capacity: number | null };
  restaurant: { name: string; currency: string; locale: string; charges: Charge[]; theme: ThemePatch | null } & Profile;
  test_payments: boolean;
  online_payments: boolean;
}
interface ApiMenu {
  categories: { name: string; name_bn: string | null; items: {
    id: string; name: string; name_bn: string | null; description: string; price: number; available: boolean; emoji: string | null;
    tags: string[]; image_url: string | null; calories: number | null; prep_minutes: number | null;
    allergens: string[];
    options: { id: string; label: string; min: number; max: number | null; price_mode: "add" | "base"; choices: { id: string; label: string; price_minor: number }[] }[];
  }[] }[];
}

/** The API's menu in the shape the screens use, in the guest's language. */
function toMenu(data: ApiMenu): Pick<MenuData, "categories" | "menu"> {
  const local = (en: string, bangla: string | null | undefined) => (getLang() === "bn" && bangla ? bangla : en);
  return {
    categories: data.categories.filter((c) => c.items.length).map((c) => local(c.name, c.name_bn)),
  menu: data.categories.flatMap((c) => c.items.map((i): MenuItem => ({
    id: i.id, category: local(c.name, c.name_bn), name: local(i.name, i.name_bn), description: i.description, price: i.price, available: i.available,
    tags: i.tags as MenuItem["tags"], emoji: i.emoji || "🍽️",
    // Uploaded photos are served by the API host; go through the same-origin proxy so phones can load them.
    image: i.image_url ? i.image_url.replace(/^https?:\/\/[^/]+(?=\/storage\/)/, "") : undefined,
    calories: i.calories ?? undefined, prepMinutes: i.prep_minutes ?? undefined,
    allergens: i.allergens,
    options: i.options.map((o) => ({ id: o.id, label: o.label, min: o.min, max: o.max, priceMode: o.price_mode, choices: o.choices.map((ch) => ({ id: ch.id, label: ch.label, price: ch.price_minor })) })),
  }))),
  };
}

/** A restaurant's public page: who they are and what they serve, with no table and no ordering. */
export async function loadPublicPage(slug: string): Promise<MenuData> {
  const data = await api<ApiMenu & { restaurant: Omit<ApiTable["restaurant"], "charges"> }>(`/r/${slug}`);
  const r = data.restaurant;
  setDefaultLang(r.locale);
  Object.assign(restaurant, { name: r.name, currency: r.currency, locale: localeFor(), branch: r.branch ?? "" });
  return {
    ...demoData,
    profile: { branch: r.branch, address: r.address, hours: r.hours, tagline: r.tagline },
    theme: r.theme,
    ...toMenu(data),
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
    profile: { branch: r.branch, address: r.address, hours: r.hours, tagline: r.tagline },
    testPayments: info.test_payments,
    onlinePayments: info.online_payments,
    theme: r.theme,
    ...toMenu(data),
  };
}
