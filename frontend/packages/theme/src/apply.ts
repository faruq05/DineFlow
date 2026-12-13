import { readableOn } from "./color";
import { defaultTheme } from "./presets";
import type { Theme, ThemePatch } from "./types";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

const shadows: Record<Theme["mode"], Record<Theme["elevation"], [string, string]>> = {
  light: {
    flat: ["none", "0 0 0 1px rgb(0 0 0 / 0.06)"],
    soft: ["0 1px 2px rgb(74 38 20 / 0.05), 0 10px 28px -12px rgb(74 38 20 / 0.16)", "0 2px 6px rgb(74 38 20 / 0.08), 0 28px 56px -20px rgb(74 38 20 / 0.34)"],
    lifted: ["0 4px 12px rgb(30 20 40 / 0.10)", "0 20px 48px rgb(30 20 40 / 0.22)"],
  },
  dark: {
    flat: ["none", "0 0 0 1px rgb(255 255 255 / 0.08)"],
    soft: ["0 2px 8px rgb(0 0 0 / 0.30)", "0 16px 40px rgb(0 0 0 / 0.45)"],
    lifted: ["0 6px 16px rgb(0 0 0 / 0.40)", "0 24px 56px rgb(0 0 0 / 0.60)"],
  },
};

const NEUTRAL = {
  light: { background: "#f9fafb", surface: "#ffffff", foreground: "#111827", muted: "#5f6675", border: "#e5e7eb" },
  dark: { background: "#0e1116", surface: "#171b22", foreground: "#f3f4f6", muted: "#a0a8b5", border: "#272d38" },
} as const;

const oneOf = <V extends string>(allowed: V[], value: unknown, fallback: V): V =>
  (allowed.includes(value as V) ? (value as V) : fallback);

/** Merge a partial theme over a base. Safe for untrusted API JSON: unknown keys are dropped. */
export function mergeTheme(base: Theme, patch: ThemePatch = {}): Theme {
  return {
    ...base,
    ...(patch.id ? { id: patch.id } : {}),
    ...(patch.name ? { name: patch.name } : {}),
    mode: patch.mode === "dark" || patch.mode === "light" ? patch.mode : base.mode,
    colors: { ...base.colors, ...patch.colors },
    typography: { ...base.typography, ...patch.typography },
    radius: patch.radius ?? base.radius,
    density: patch.density ?? base.density,
    elevation: patch.elevation ?? base.elevation,
    borderWidth: patch.borderWidth ?? base.borderWidth,
    glass: { ...base.glass, ...patch.glass },
    hero: oneOf(["bistro", "garden", "night"], patch.hero, base.hero),
    menuStyle: oneOf(["editorial", "compact"], patch.menuStyle, base.menuStyle),
    assistantStyle: oneOf(["inline", "floating"], patch.assistantStyle, base.assistantStyle),
  };
}

/** Switch light/dark while keeping the brand colors (primary, secondary, accent). */
export function setMode(theme: Theme, mode: Theme["mode"]): Theme {
  if (theme.mode === mode) return theme;
  const n = NEUTRAL[mode];
  const status = mode === "dark"
    ? { success: "#4ade80", warning: "#fbbf24", danger: "#f87171" }
    : { success: "#15803d", warning: "#b45309", danger: "#dc2626" };
  return { ...theme, mode, id: "custom", name: "Custom", colors: { ...theme.colors, ...n, ...status } };
}

/** Theme → CSS custom properties. The only contract between themes and components. */
export function themeToCssVars(theme: Theme): Record<string, string> {
  const c = theme.colors;
  const r = clamp(theme.radius, 0, 32);
  const d = clamp(theme.density, 0.7, 1.4);
  const dark = theme.mode === "dark";
  const [shadow, shadowLg] = shadows[dark ? "dark" : "light"][theme.elevation];
  const alpha = Math.round(clamp(theme.glass.opacity, 0.3, 1) * 100);
  return {
    "--df-bg": c.background,
    "--df-surface": c.surface,
    "--df-fg": c.foreground,
    "--df-muted": c.muted,
    "--df-border": c.border,
    "--df-primary": c.primary,
    "--df-primary-fg": c.primaryForeground ?? readableOn(c.primary),
    "--df-secondary": c.secondary,
    "--df-secondary-fg": c.secondaryForeground ?? readableOn(c.secondary),
    "--df-accent": c.accent,
    "--df-accent-fg": c.accentForeground ?? readableOn(c.accent),
    "--df-success": c.success,
    "--df-warning": c.warning,
    "--df-danger": c.danger,
    "--df-font-sans": theme.typography.fontSans,
    "--df-font-display": theme.typography.fontDisplay,
    "--df-font-size": `${theme.typography.baseSize}px`,
    "--df-heading-weight": String(theme.typography.headingWeight),
    "--df-radius-sm": `${Math.round(r * 0.5)}px`,
    "--df-radius": `${r}px`,
    "--df-radius-lg": `${Math.min(32, r * 2)}px`,
    "--df-radius-button": r >= 10 ? "999px" : `${r}px`,
    "--df-space": `${d}`,
    "--df-shadow": shadow,
    "--df-shadow-lg": shadowLg,
    "--df-glass-bg": `color-mix(in srgb, ${c.surface} ${alpha}%, transparent)`,
    "--df-glass-border": dark ? "rgb(255 255 255 / 0.16)" : "rgb(255 255 255 / 0.75)",
    "--df-glass-line": dark ? "rgb(255 255 255 / 0.10)" : `color-mix(in srgb, ${c.foreground} 8%, transparent)`,
    "--df-glass-blur": `${Math.round(clamp(theme.glass.blur, 0, 40))}px`,
    "--df-border-width": `${clamp(theme.borderWidth, 0, 3)}px`,
    "--df-glass-shadow": dark ? "0 12px 40px rgb(0 0 0 / 0.45)" : "0 12px 40px rgb(60 40 120 / 0.16)",
    "--df-scheme": dark ? "dark" : "light",
  };
}

export function applyTheme(theme: Theme, el: HTMLElement = document.documentElement): void {
  for (const [k, v] of Object.entries(themeToCssVars(theme))) el.style.setProperty(k, v);
  el.style.colorScheme = theme.mode;
  el.dataset.theme = theme.id;
  el.dataset.mode = theme.mode;
  if (el === document.documentElement) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.colors.background);
  }
}

export { defaultTheme };
