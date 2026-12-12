import { kebab } from "./palette";
import { contrastRatio, isHex } from "./color";
import { defaultTheme } from "./presets";
import { generateRoles } from "./palette";
import type { Roles, Theme, ThemePatch } from "./types";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo));

const RADII: Record<Theme["radius"], Record<"sm" | "base" | "md" | "lg" | "xl" | "full", string>> = {
  pill: { sm: "6px", base: "12px", md: "16px", lg: "24px", xl: "32px", full: "9999px" },
  soft: { sm: "4px", base: "8px", md: "12px", lg: "16px", xl: "20px", full: "14px" },
  crisp: { sm: "2px", base: "4px", md: "6px", lg: "8px", xl: "10px", full: "6px" },
};

const SHADOWS: Record<Theme["elevation"], [string, string, string]> = {
  flat: ["none", "none", "none"],
  soft: ["0 1px 2px rgb(31 27 23 / 0.06)", "0 4px 12px rgb(31 27 23 / 0.08)", "0 12px 32px rgb(31 27 23 / 0.16)"],
  lifted: ["0 2px 6px rgb(31 27 23 / 0.12)", "0 10px 24px rgb(31 27 23 / 0.16)", "0 24px 56px rgb(31 27 23 / 0.28)"],
};

/** Only keep valid hex values from untrusted JSON. */
function cleanRoles(base: Roles, patch?: Partial<Roles>): Roles {
  const out = { ...base };
  if (!patch) return out;
  for (const k of Object.keys(base) as Array<keyof Roles>) {
    const v = patch[k];
    if (typeof v === "string" && isHex(v)) out[k] = v.toUpperCase();
  }
  return out;
}

/** Merge a partial theme over a base. Safe for untrusted API JSON: unknown keys and invalid values are dropped. */
export function mergeTheme(base: Theme, patch: ThemePatch = {}): Theme {
  const seeds = { ...base.seeds };
  for (const k of ["primary", "secondary", "tertiary", "neutral"] as const) {
    const v = patch.seeds?.[k];
    if (typeof v === "string" && isHex(v)) seeds[k] = v.toUpperCase();
  }
  const str = (v: unknown, fallback: string) => (typeof v === "string" && v.length > 0 && v.length < 300 ? v : fallback);
  return {
    id: str(patch.id, base.id).slice(0, 40),
    name: str(patch.name, base.name).slice(0, 60),
    mode: patch.mode === "dark" || patch.mode === "light" ? patch.mode : base.mode,
    seeds,
    palette: { light: cleanRoles(base.palette.light, patch.palette?.light), dark: cleanRoles(base.palette.dark, patch.palette?.dark) },
    typography: {
      display: str(patch.typography?.display, base.typography.display),
      body: str(patch.typography?.body, base.typography.body),
      mono: str(patch.typography?.mono, base.typography.mono),
      baseSize: clamp(patch.typography?.baseSize ?? base.typography.baseSize, 14, 20),
    },
    radius: patch.radius === "pill" || patch.radius === "soft" || patch.radius === "crisp" ? patch.radius : base.radius,
    density: clamp(patch.density ?? base.density, 0.85, 1.2),
    elevation: patch.elevation === "flat" || patch.elevation === "soft" || patch.elevation === "lifted" ? patch.elevation : base.elevation,
    glass: { blur: clamp(patch.glass?.blur ?? base.glass.blur, 0, 40), opacity: clamp(patch.glass?.opacity ?? base.glass.opacity, 0.3, 1) },
    layout: {
      menu: patch.layout?.menu === "compact" || patch.layout?.menu === "editorial" ? patch.layout.menu : base.layout.menu,
      assistant: patch.layout?.assistant === "floating" || patch.layout?.assistant === "inline" ? patch.layout.assistant : base.layout.assistant,
    },
    branding: {
      tagline: typeof patch.branding?.tagline === "string" ? patch.branding.tagline.slice(0, 80) : base.branding.tagline,
      heroImage: typeof patch.branding?.heroImage === "string" && /^https?:\/\//.test(patch.branding.heroImage) ? patch.branding.heroImage.slice(0, 500) : base.branding.heroImage,
    },
  };
}

/** Change brand colors: regenerates both light and dark palettes from the new seeds. */
export function withSeeds(theme: Theme, seeds: Partial<Theme["seeds"]>): Theme {
  const next = { ...theme.seeds, ...seeds };
  return { ...theme, id: "custom", name: "Custom", seeds: next, palette: { light: generateRoles(next, "light"), dark: generateRoles(next, "dark") } };
}

/** Theme to CSS custom properties. The only contract between themes and components. */
export function themeToCssVars(theme: Theme): Record<string, string> {
  const roles = theme.palette[theme.mode];
  const dark = theme.mode === "dark";
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(roles)) vars[`--c-${kebab(k)}`] = v;

  const r = RADII[theme.radius];
  const [s1, s2, s3] = SHADOWS[theme.elevation];
  const d = clamp(theme.density, 0.85, 1.2);
  const alpha = Math.round(clamp(theme.glass.opacity, 0.3, 1) * 100);
  Object.assign(vars, {
    "--r-sm": r.sm, "--r-base": r.base, "--r-md": r.md, "--r-lg": r.lg, "--r-xl": r.xl, "--r-full": r.full,
    "--space": String(d),
    "--shadow-sm": s1, "--shadow-md": s2, "--shadow-lg": s3,
    "--font-display": theme.typography.display,
    "--font-body": theme.typography.body,
    "--font-mono": theme.typography.mono,
    "--font-size": `${clamp(theme.typography.baseSize, 14, 20)}px`,
    "--glass-bg": `color-mix(in srgb, ${roles.surfaceContainerLowest} ${alpha}%, transparent)`,
    "--glass-blur": `${Math.round(clamp(theme.glass.blur, 0, 40))}px`,
    "--glass-border": dark ? "rgb(255 255 255 / 0.14)" : "rgb(255 255 255 / 0.7)",
  });
  return vars;
}

export function applyTheme(theme: Theme, el: HTMLElement = document.documentElement): void {
  for (const [k, v] of Object.entries(themeToCssVars(theme))) el.style.setProperty(k, v);
  el.style.colorScheme = theme.mode;
  el.dataset.theme = theme.id;
  el.dataset.mode = theme.mode;
  if (el === document.documentElement) {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.palette[theme.mode].background);
  }
}

/** The accessibility pairs the design system guarantees (WCAG AA 4.5:1 for text). */
export function contrastReport(theme: Theme): Array<{ label: string; ratio: number; ok: boolean }> {
  const out: Array<{ label: string; ratio: number; ok: boolean }> = [];
  for (const mode of ["light", "dark"] as const) {
    const r = theme.palette[mode];
    const pairs: Array<[string, string, string]> = [
      ["Text on background", r.onBackground, r.background],
      ["Text on cards", r.onSurface, r.surfaceContainerLowest],
      ["Button text", r.onPrimary, r.primary],
      ["Secondary button text", r.onSecondary, r.secondary],
      ["Muted text", r.onSurfaceVariant, r.surfaceVariant],
    ];
    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg);
      out.push({ label: `${label} (${mode})`, ratio, ok: ratio >= 4.5 });
    }
  }
  return out;
}

export { defaultTheme };
