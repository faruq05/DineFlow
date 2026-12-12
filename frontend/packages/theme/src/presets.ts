import type { Theme } from "./types";

export const fontStacks = {
  modern: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, 'Segoe UI', sans-serif",
  editorial: "'Fraunces Variable', 'Palatino Linotype', Georgia, serif",
  system: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
  rounded: "ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, sans-serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
} as const;

/** Platform default: plum and violet on a lavender white, lime for highlights. */
export const dineflow: Theme = {
  id: "dineflow",
  name: "Lavender",
  colors: {
    background: "#f6f4fb",
    surface: "#ffffff",
    foreground: "#1d1830",
    muted: "#6a6480",
    border: "#e8e4f2",
    primary: "#6d3fd9",
    secondary: "#e2679f",
    accent: "#bef264",
    success: "#15803d",
    warning: "#b45309",
    danger: "#d92d4a",
  },
  typography: { fontSans: fontStacks.modern, fontDisplay: fontStacks.modern, baseSize: 16, headingWeight: 700 },
  radius: 16,
  density: 1,
  elevation: "soft",
  borderWidth: 1,
  glass: { blur: 22, opacity: 0.62 },
};

export const forest: Theme = {
  ...dineflow,
  id: "forest",
  name: "Forest",
  colors: {
    ...dineflow.colors,
    background: "#f5f2ea",
    surface: "#fffdf8",
    foreground: "#14231b",
    muted: "#5d6b61",
    border: "#e4ded0",
    primary: "#1f4d36",
    secondary: "#c9772e",
    accent: "#d6ee7a",
  },
  typography: { ...dineflow.typography, fontDisplay: fontStacks.editorial, headingWeight: 600 },
  radius: 18,
};

export const ember: Theme = {
  ...dineflow,
  id: "ember",
  name: "Ember",
  colors: {
    ...dineflow.colors,
    background: "#fff6e8",
    surface: "#fffdf8",
    foreground: "#33130c",
    muted: "#7d5c50",
    border: "#f2dfc4",
    primary: "#9b2410",
    secondary: "#f08a24",
    accent: "#ffd166",
  },
  radius: 22,
};

export const midnight: Theme = {
  ...dineflow,
  id: "midnight",
  name: "Midnight",
  colors: {
    background: "#0e0c17",
    surface: "#18152a",
    foreground: "#f4f2fb",
    muted: "#a7a1be",
    border: "#2c2745",
    primary: "#a98bff",
    secondary: "#f08cc0",
    accent: "#bef264",
    success: "#4ade80",
    warning: "#fbbf24",
    danger: "#fb7185",
  },
  elevation: "lifted",
  glass: { blur: 26, opacity: 0.55 },
};

export const terracotta: Theme = {
  ...dineflow,
  id: "terracotta",
  name: "Terracotta",
  colors: {
    ...dineflow.colors,
    background: "#faf5ef",
    surface: "#fffdf9",
    foreground: "#2b1d14",
    muted: "#7a6657",
    border: "#eadccc",
    primary: "#b23c0a",
    secondary: "#4d7c0f",
    accent: "#f4c95d",
  },
  typography: { ...dineflow.typography, fontDisplay: fontStacks.editorial, headingWeight: 600 },
  radius: 8,
  density: 1.05,
  elevation: "lifted",
};

export const mono: Theme = {
  ...dineflow,
  id: "mono",
  name: "Mono",
  colors: {
    ...dineflow.colors,
    background: "#fafafa",
    surface: "#ffffff",
    foreground: "#0a0a0a",
    muted: "#6b6b6b",
    border: "#e5e5e5",
    primary: "#0a0a0a",
    secondary: "#525252",
    accent: "#2563eb",
  },
  typography: { ...dineflow.typography, fontSans: fontStacks.system, fontDisplay: fontStacks.system },
  radius: 4,
  density: 0.92,
  elevation: "flat",
};

export const presets: Theme[] = [dineflow, forest, ember, midnight, terracotta, mono];
export const defaultTheme = dineflow;
