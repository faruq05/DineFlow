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

/** Flat and light: no borders, no shadows, larger text. For a clean, uncluttered admin. */
export const softFlat: Theme = {
  ...shared, id: "soft-flat", name: "Soft Flat", mode: "light", radius: 16, elevation: "flat", borderWidth: 0, density: 1.05,
  typography: { ...shared.typography, baseSize: 16, headingWeight: 650 },
  colors: { background: "#f6f7fb", surface: "#ffffff", foreground: "#161a23", muted: "#5b6372", border: "#e4e7ee",
    primary: "#3b5bdb", secondary: "#0f766e", accent: "#f59f00", success: "#2f9e44", warning: "#8a5a00", danger: "#d6336c" },
};

/** Cool slate with a single blue accent; soft borders. */
export const slate: Theme = {
  ...shared, id: "slate", name: "Slate", mode: "light", radius: 10, elevation: "soft", borderWidth: 0.5,
  colors: { background: "#f4f6f8", surface: "#ffffff", foreground: "#1b2430", muted: "#52606d", border: "#dde3ea",
    primary: "#1d4ed8", secondary: "#334155", accent: "#0ea5e9", success: "#15803d", warning: "#92400e", danger: "#b91c1c" },
};

/** Dark graphite for long shifts. */
export const graphite: Theme = {
  ...shared, id: "graphite", name: "Graphite", mode: "dark", radius: 8, elevation: "flat", borderWidth: 0,
  colors: { background: "#111316", surface: "#1a1d22", foreground: "#e7eaf0", muted: "#a3acb9", border: "#2a2f37",
    primary: "#7aa2ff", secondary: "#5eead4", accent: "#fbbf24", success: "#4ade80", warning: "#fbbf24", danger: "#f87171",
    primaryForeground: "#0b1530", secondaryForeground: "#052e2b" },
};

/** Platform Admin default: deep pine on cool alabaster, with white data cards and hairline borders. */
export const platformPine: Theme = {
  ...shared, id: "platform-pine", name: "Platform Pine", mode: "light", radius: 10, elevation: "soft", borderWidth: 1, density: 1,
  typography: { fontSans: font("commissioner"), fontDisplay: font("albert-sans"), baseSize: 15, headingWeight: 600 },
  colors: { background: "#f8faf8", surface: "#ffffff", foreground: "#191c1c", muted: "#3f4947", border: "#bec9c7",
    primary: "#004541", secondary: "#4a6360", accent: "#8fd3cc", success: "#15803d", warning: "#b45309", danger: "#ba1a1a",
    primaryForeground: "#ffffff", secondaryForeground: "#ffffff" },
};

export const presets: Theme[] = [warmBistro, deepForest, espresso, sunlitOat, softFlat, slate, graphite, platformPine];
export const defaultTheme = warmBistro;
