import { readableOn } from "./color";
import type { Theme, ThemePatch } from "./types";
import { defaultTheme } from "./presets";

const shadows: Record<Theme["elevation"], [string, string]> = {
  flat: ["none", "0 0 0 1px rgb(0 0 0 / 0.06)"],
  soft: ["0 1px 2px rgb(16 24 40 / 0.06), 0 1px 3px rgb(16 24 40 / 0.08)", "0 8px 24px rgb(16 24 40 / 0.12)"],
  lifted: ["0 2px 6px rgb(40 20 10 / 0.10)", "0 16px 40px rgb(40 20 10 / 0.20)"],
};

const clamp = (v: number, min: number, max: number) => (Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min);

/** Merge a partial theme over a base. Safe for untrusted API JSON: unknown keys are dropped. */
export function mergeTheme(base: Theme, patch: ThemePatch = {}): Theme {
  return {
    ...base,
    ...(patch.id ? { id: patch.id } : {}),
    ...(patch.name ? { name: patch.name } : {}),
    colors: { ...base.colors, ...patch.colors },
    typography: { ...base.typography, ...patch.typography },
    radius: patch.radius ?? base.radius,
    density: patch.density ?? base.density,
    elevation: patch.elevation ?? base.elevation,
    borderWidth: patch.borderWidth ?? base.borderWidth,
    glass: { ...base.glass, ...patch.glass },
  };
}

/** Theme → CSS custom properties. The only contract between themes and components. */
export function themeToCssVars(theme: Theme): Record<string, string> {
  const c = theme.colors;
  const r = Math.max(0, Math.min(32, theme.radius));
  const d = Math.max(0.7, Math.min(1.4, theme.density));
  const [shadow, shadowLg] = shadows[theme.elevation];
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
    "--df-radius-lg": `${Math.round(r * 1.5)}px`,
    "--df-space": `${d}`,
    "--df-shadow": shadow,
    "--df-shadow-lg": shadowLg,
    "--df-border-width": `${clamp(theme.borderWidth, 0, 3)}px`,
    "--df-glass-blur": `${clamp(theme.glass.blur, 0, 40)}px`,
    "--df-glass-opacity": `${Math.round(clamp(theme.glass.opacity, 0.3, 1) * 100)}%`,
  };
}

export function applyTheme(theme: Theme, el: HTMLElement = document.documentElement): void {
  for (const [k, v] of Object.entries(themeToCssVars(theme))) el.style.setProperty(k, v);
  el.dataset.theme = theme.id;
}

export { defaultTheme };
