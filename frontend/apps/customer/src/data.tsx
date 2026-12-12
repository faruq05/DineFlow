import { createContext, useContext } from "react";
import { categories, menu, restaurant, type MenuItem } from "@dineflow/mocks";
import type { ThemePatch } from "@dineflow/theme";
import { api } from "./api";

export interface MenuData {
  /** null = demo preview (no QR scanned): sample menu, ordering disabled. */
  token: string | null;
  tableName: string;
  menu: MenuItem[];
  categories: string[];
  theme: ThemePatch | null;
}

export const demoData: MenuData = { token: null, tableName: "Demo", menu, categories: [...categories], theme: null };

const Ctx = createContext<MenuData>(demoData);
export const MenuProvider = Ctx.Provider;
export const useMenu = () => useContext(Ctx);

export const tokenFromPath = (path: string) => /^\/t\/([a-f0-9]{64})\/?$/.exec(path)?.[1] ?? null;

interface ApiTable {
  table: { name: string };
  restaurant: { name: string; currency: string; locale: string; service_charge_bps: number; tax_bps: number; theme: ThemePatch | null };
}
interface ApiMenu {
  categories: { name: string; items: {
    id: string; name: string; description: string; price: number; available: boolean; emoji: string | null;
    tags: string[]; image_url: string | null;
    options: { id: string; label: string; required: boolean; choices: { id: string; label: string; price_minor: number }[] }[];
  }[] }[];
}

export async function loadMenu(token: string): Promise<MenuData> {
  const [info, data] = await Promise.all([api<ApiTable>(`/t/${token}`), api<ApiMenu>(`/t/${token}/menu`)]);
  const r = info.restaurant;
  // Money formatting and cart estimates read this object; fill it from the restaurant's own settings.
  Object.assign(restaurant, {
    name: r.name, currency: r.currency, locale: r.locale === "bn" ? "bn-BD" : "en-BD", branch: "",
    serviceChargeBps: r.service_charge_bps, taxBps: r.tax_bps,
  });
  return {
    token,
    tableName: info.table.name,
    theme: r.theme,
    categories: data.categories.filter((c) => c.items.length).map((c) => c.name),
    menu: data.categories.flatMap((c) => c.items.map((i): MenuItem => ({
      id: i.id, category: c.name, name: i.name, description: i.description, price: i.price, available: i.available,
      tags: i.tags as MenuItem["tags"], emoji: i.emoji || "🍽️", image: i.image_url ?? undefined,
      options: i.options.map((o) => ({ ...o, choices: o.choices.map((ch) => ({ id: ch.id, label: ch.label, price: ch.price_minor })) })),
    }))),
  };
}
