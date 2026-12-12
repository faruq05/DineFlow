import { contrastRatio, mix, pickReadable, readableOn, shade, tint } from "./color";
import type { Roles, Seeds } from "./types";

const ERROR_LIGHT = { error: "#BA1A1A", onError: "#FFFFFF", errorContainer: "#FFDAD6", onErrorContainer: "#93000A" };
const ERROR_DARK = { error: "#FFB4AB", onError: "#690005", errorContainer: "#93000A", onErrorContainer: "#FFDAD6" };
const ACCENTS = { saffronAccent: "#E89B2D", herbSuccess: "#1F4E3D", chiliAlert: "#C84B24" };

/** Darkens `c` until white or near-black text reaches AA on it. */
function fit(c: string): string {
  let out = c;
  for (let i = 0; i < 12 && contrastRatio(out, "#FFFFFF") < 4.5 && contrastRatio(out, "#1A1A1A") < 4.5; i++) out = shade(out, 0.06);
  return out;
}

/** Derives a full role set from four seed colors. The Warm Bistro preset uses hand-tuned values instead. */
export function generateRoles(seeds: Seeds, mode: "light" | "dark"): Roles {
  const { primary, secondary, tertiary, neutral } = seeds;
  const dark = mode === "dark";

  const bg = dark ? shade(neutral, 0.9) : neutral;
  const fg = dark ? mix("#FFFFFF", neutral, 0.12) : shade(neutral, 0.88);
  const lift = (t: number) => (dark ? mix(bg, "#FFFFFF", t) : mix(bg, fg, t));

  const p = dark ? tint(primary, 0.55) : primary;
  const s = dark ? tint(secondary, 0.55) : secondary;
  const t = dark ? tint(tertiary, 0.55) : tertiary;

  const pc = fit(dark ? shade(primary, 0.15) : mix(primary, "#FFFFFF", 0.1));
  const sc = dark ? shade(secondary, 0.45) : tint(secondary, 0.72);
  const tc = fit(dark ? shade(tertiary, 0.2) : mix(tertiary, "#FFFFFF", 0.1));

  const surfaceVariant = dark ? shade(primary, 0.62) : tint(primary, 0.86);
  const onSurface = fg;

  return {
    primary: p, onPrimary: readableOn(p),
    primaryContainer: pc, onPrimaryContainer: pickReadable(pc, [tint(primary, 0.85), "#FFFFFF", "#1A1A1A"]),
    secondary: s, onSecondary: readableOn(s),
    secondaryContainer: sc, onSecondaryContainer: pickReadable(sc, [dark ? tint(secondary, 0.8) : shade(secondary, 0.55), "#FFFFFF", "#1A1A1A"]),
    tertiary: t, onTertiary: readableOn(t),
    tertiaryContainer: tc, onTertiaryContainer: pickReadable(tc, [tint(tertiary, 0.85), "#FFFFFF", "#1A1A1A"]),
    ...(dark ? ERROR_DARK : ERROR_LIGHT),
    background: bg, onBackground: fg,
    surface: bg, surfaceDim: dark ? bg : shade(bg, 0.1), surfaceBright: dark ? lift(0.1) : bg,
    surfaceContainerLowest: dark ? shade(bg, 0.25) : "#FFFFFF",
    surfaceContainerLow: lift(dark ? 0.03 : 0.03),
    surfaceContainer: lift(dark ? 0.055 : 0.055),
    surfaceContainerHigh: lift(dark ? 0.09 : 0.085),
    surfaceContainerHighest: lift(dark ? 0.13 : 0.12),
    onSurface,
    surfaceVariant,
    onSurfaceVariant: pickReadable(surfaceVariant, [dark ? tint(primary, 0.78) : shade(primary, 0.62), "#FFFFFF", "#1A1A1A"]),
    outline: dark ? mix(fg, bg, 0.5) : mix(fg, bg, 0.5),
    outlineVariant: dark ? shade(primary, 0.62) : tint(primary, 0.75),
    inverseSurface: dark ? fg : mix(fg, bg, 0.12),
    inverseOnSurface: dark ? mix(bg, "#000000", 0.1) : mix(bg, "#FFFFFF", 0.3),
    inversePrimary: dark ? shade(primary, 0.2) : tint(primary, 0.6),
    ...ACCENTS,
  };
}

export const ROLE_KEYS = Object.keys(generateRoles({ primary: "#000", secondary: "#000", tertiary: "#000", neutral: "#FFF" }, "light")) as Array<keyof Roles>;

export const kebab = (k: string): string => k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
