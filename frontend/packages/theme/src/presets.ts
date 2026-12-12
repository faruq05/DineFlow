import { font } from "./fonts";
import type { Theme } from "./types";

const status = { success: "#15803d", warning: "#b45309", danger: "#dc2626" };
const darkStatus = { success: "#4ade80", warning: "#fbbf24", danger: "#f87171" };

/** Platform default (DineFlow brand violet). */
export const dineflow: Theme = {
  id: "dineflow", name: "DineFlow", mode: "light",
  colors: { background: "#f7f6fb", surface: "#ffffff", foreground: "#17151f", muted: "#625f73", border: "#e6e3f0",
    primary: "#6d28d9", secondary: "#0d9488", accent: "#a3e635", ...status },
  typography: { fontSans: font("inter"), fontDisplay: font("outfit"), baseSize: 16, headingWeight: 650 },
  radius: 14, density: 1, elevation: "soft", borderWidth: 1, glass: { blur: 18, opacity: 0.58 },
};

/** Soft lavender glass, inspired by AI-assistant apps. */
export const aurora: Theme = {
  id: "aurora", name: "Aurora", mode: "light",
  colors: { background: "#efeafd", surface: "#ffffff", foreground: "#1f1b3a", muted: "#5b5679", border: "#d9d1f3",
    primary: "#6a47e0", secondary: "#d6409f", accent: "#c4b5fd", ...status },
  typography: { fontSans: font("dm-sans"), fontDisplay: font("dm-sans"), baseSize: 16, headingWeight: 600 },
  radius: 22, density: 1, elevation: "soft", borderWidth: 1, glass: { blur: 22, opacity: 0.47 },
};

/** Warm dark: deep maroon with orange. */
export const ember: Theme = {
  id: "ember", name: "Ember", mode: "dark",
  colors: { background: "#260905", surface: "#3a1409", foreground: "#fff1e3", muted: "#e3b496", border: "#5a2616",
    primary: "#fb923c", secondary: "#fbbf24", accent: "#fdba74", ...darkStatus },
  typography: { fontSans: font("dm-sans"), fontDisplay: font("outfit"), baseSize: 16, headingWeight: 700 },
  radius: 20, density: 1, elevation: "lifted", borderWidth: 1, glass: { blur: 16, opacity: 0.63 },
};

/** Dark editorial green with lime. */
export const forest: Theme = {
  id: "forest", name: "Forest", mode: "dark",
  colors: { background: "#0e1912", surface: "#16251b", foreground: "#f1f5ee", muted: "#a9bbab", border: "#25392b",
    primary: "#bef264", secondary: "#34d399", accent: "#d9f99d", ...darkStatus },
  typography: { fontSans: font("inter"), fontDisplay: font("fraunces"), baseSize: 16, headingWeight: 600 },
  radius: 16, density: 1, elevation: "soft", borderWidth: 1, glass: { blur: 17, opacity: 0.6 },
};

/** Light butter-yellow with black buttons. */
export const citrus: Theme = {
  id: "citrus", name: "Citrus", mode: "light",
  colors: { background: "#f5f3cf", surface: "#fffff0", foreground: "#1b1b12", muted: "#5a5a40", border: "#e2e0b0",
    primary: "#15150d", secondary: "#8a9a10", accent: "#e4e84a", ...status },
  typography: { fontSans: font("dm-sans"), fontDisplay: font("space-grotesk"), baseSize: 16, headingWeight: 700 },
  radius: 24, density: 1.05, elevation: "soft", borderWidth: 1, glass: { blur: 19, opacity: 0.55 },
};

/** Clean white with indigo. */
export const fresh: Theme = {
  id: "fresh", name: "Fresh", mode: "light",
  colors: { background: "#f3f5f9", surface: "#ffffff", foreground: "#14172b", muted: "#5d6178", border: "#e3e6ef",
    primary: "#2e2f78", secondary: "#e5484d", accent: "#86efac", ...status },
  typography: { fontSans: font("inter"), fontDisplay: font("inter"), baseSize: 16, headingWeight: 650 },
  radius: 12, density: 1, elevation: "soft", borderWidth: 1, glass: { blur: 15, opacity: 0.66 },
};

export const presets: Theme[] = [dineflow, aurora, ember, forest, citrus, fresh];
export const defaultTheme = dineflow;
