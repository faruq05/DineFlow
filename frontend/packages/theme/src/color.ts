export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1]!;
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const isHex = (v: string): boolean => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());

export function toHex(rgb: [number, number, number]): string {
  return "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Linear mix in sRGB: t = 0 returns a, t = 1 returns b. */
export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a) ?? [0, 0, 0], y = parseHex(b) ?? [0, 0, 0];
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
export const tint = (c: string, t: number) => mix(c, "#FFFFFF", t);
export const shade = (c: string, t: number) => mix(c, "#000000", t);

const channel = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };

export function luminance(hex: string): number {
  const rgb = parseHex(hex);
  return rgb ? 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]) : 0;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white text, whichever reads better on `bg`. */
export function readableOn(bg: string): string {
  return contrastRatio(bg, "#FFFFFF") >= contrastRatio(bg, "#1A1A1A") ? "#FFFFFF" : "#1A1A1A";
}

/** First candidate that reaches `min` contrast on `bg`, otherwise the best of black/white. */
export function pickReadable(bg: string, candidates: string[], min = 4.5): string {
  return candidates.find((c) => contrastRatio(c, bg) >= min) ?? readableOn(bg);
}
