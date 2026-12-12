import type { Theme } from "./types";

const sans = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Platform default (DineFlow brand: Midnight, Violet, Lime). */
export const dineflow: Theme = {
  id: "dineflow",
  name: "DineFlow",
  colors: {
    background: "#f9fafb",
    surface: "#ffffff",
    foreground: "#111827",
    muted: "#6b7280",
    border: "#e5e7eb",
    primary: "#7c3aed",
    accent: "#a3e635",
    success: "#16a34a",
    warning: "#d97706",
    danger: "#dc2626",
  },
  typography: { fontSans: sans, fontDisplay: sans, baseSize: 16, headingWeight: 650 },
  radius: 12,
  density: 1,
  elevation: "soft",
};

export const midnight: Theme = {
  ...dineflow,
  id: "midnight",
  name: "Midnight",
  colors: {
    background: "#0b1020",
    surface: "#141a2e",
    foreground: "#f3f4f6",
    muted: "#9ca3af",
    border: "#252d47",
    primary: "#a78bfa",
    accent: "#a3e635",
    success: "#4ade80",
    warning: "#fbbf24",
    danger: "#f87171",
  },
  elevation: "flat",
};

export const terracotta: Theme = {
  ...dineflow,
  id: "terracotta",
  name: "Terracotta",
  colors: {
    background: "#faf5ef",
    surface: "#fffdf9",
    foreground: "#2b1d14",
    muted: "#7a6657",
    border: "#eadccc",
    primary: "#c2410c",
    accent: "#4d7c0f",
    success: "#4d7c0f",
    warning: "#b45309",
    danger: "#b91c1c",
  },
  typography: {
    fontSans: sans,
    fontDisplay: "'Iowan Old Style', 'Palatino Linotype', Georgia, serif",
    baseSize: 16,
    headingWeight: 600,
  },
  radius: 6,
  density: 1.1,
  elevation: "lifted",
};

export const mono: Theme = {
  ...dineflow,
  id: "mono",
  name: "Mono",
  colors: {
    background: "#ffffff",
    surface: "#ffffff",
    foreground: "#0a0a0a",
    muted: "#737373",
    border: "#e5e5e5",
    primary: "#0a0a0a",
    accent: "#2563eb",
    success: "#15803d",
    warning: "#a16207",
    danger: "#b91c1c",
  },
  radius: 2,
  density: 0.9,
  elevation: "flat",
};

export const presets: Theme[] = [dineflow, midnight, terracotta, mono];
export const defaultTheme = dineflow;
