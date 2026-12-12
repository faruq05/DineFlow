import { font } from "./fonts";
import type { Theme } from "./types";

const shared = {
  typography: { fontSans: font("instrument-sans"), fontDisplay: font("dm-sans"), baseSize: 16, headingWeight: 700 },
  radius: 12, density: 1, elevation: "soft", borderWidth: 1, glass: { blur: 16, opacity: 0.85 },
  hero: "bistro", menuStyle: "editorial", assistantStyle: "inline",
} satisfies Partial<Theme>;

/** Default look from the DineFlow design system. */
export const warmBistro: Theme = {
  ...shared, id: "warm-bistro", name: "Warm Bistro", mode: "light",
  colors: { background: "#fff8f5", surface: "#ffffff", foreground: "#1f1b17", muted: "#59413c", border: "#e8d3cc",
    primary: "#962305", secondary: "#396755", accent: "#e89b2d", success: "#2d6a4f", warning: "#704500", danger: "#ba1a1a" },
};

export const deepForest: Theme = {
  ...shared, id: "deep-forest", name: "Deep Forest", mode: "light",
  colors: { background: "#f5f8f4", surface: "#ffffff", foreground: "#15211b", muted: "#41544a", border: "#cfdfd4",
    primary: "#1f4e3d", secondary: "#8a4b12", accent: "#d9a441", success: "#2d6a4f", warning: "#704500", danger: "#ba1a1a" },
};

export const espresso: Theme = {
  ...shared, id: "espresso", name: "Espresso", mode: "dark",
  colors: { background: "#17130f", surface: "#231f1b", foreground: "#eae1da", muted: "#d8c2bc", border: "#4a3a35",
    primary: "#ffb4a3", secondary: "#a0d1bb", accent: "#ffb95f", success: "#a0d1bb", warning: "#ffb95f", danger: "#ffb4ab",
    primaryForeground: "#621100", secondaryForeground: "#05372a" },
};

export const sunlitOat: Theme = {
  ...shared, id: "sunlit-oat", name: "Sunlit Oat", mode: "light",
  colors: { background: "#faf5e8", surface: "#fffdf7", foreground: "#2a2418", muted: "#5d513b", border: "#e6dabd",
    primary: "#704500", secondary: "#396755", accent: "#e89b2d", success: "#2d6a4f", warning: "#704500", danger: "#ba1a1a" },
};

export const presets: Theme[] = [warmBistro, deepForest, espresso, sunlitOat];
export const defaultTheme = warmBistro;
