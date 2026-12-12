import { generateRoles } from "./palette";
import { BODY_FONTS, DISPLAY_FONTS, MONO_STACK } from "./fonts";
import type { Seeds, Theme } from "./types";
import { warmBistroDark, warmBistroLight } from "./warmBistro";

const base = {
  typography: { display: DISPLAY_FONTS[0]!.stack, body: BODY_FONTS[0]!.stack, mono: MONO_STACK, baseSize: 16 },
  radius: "pill" as const,
  density: 1,
  elevation: "soft" as const,
  glass: { blur: 16, opacity: 0.85 },
  layout: { menu: "editorial" as const, assistant: "inline" as const },
  branding: {},
};

const fromSeeds = (id: string, name: string, seeds: Seeds, mode: Theme["mode"] = "light"): Theme => ({
  ...base, id, name, mode, seeds,
  palette: { light: generateRoles(seeds, "light"), dark: generateRoles(seeds, "dark") },
});

/** Platform default: the hand-tuned Warm Bistro palette from the design system. */
export const warmBistro: Theme = {
  ...base, id: "warm-bistro", name: "Warm Bistro", mode: "light",
  seeds: { primary: "#962305", secondary: "#396755", tertiary: "#704500", neutral: "#FFF8F5" },
  palette: { light: warmBistroLight, dark: warmBistroDark },
};

export const deepForest = fromSeeds("deep-forest", "Deep Forest", { primary: "#2F6B54", secondary: "#8A5A12", tertiary: "#962305", neutral: "#F5F9F4" });
export const espresso = fromSeeds("espresso", "Espresso", { primary: "#9A5B0B", secondary: "#962305", tertiary: "#6B4E3A", neutral: "#F7EFE8" }, "dark");
export const sunlitOat = fromSeeds("sunlit-oat", "Sunlit Oat", { primary: "#704500", secondary: "#396755", tertiary: "#915B00", neutral: "#FBF4E6" });

export const presets: Theme[] = [warmBistro, deepForest, espresso, sunlitOat];
export const defaultTheme = warmBistro;
