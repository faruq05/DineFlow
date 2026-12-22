export interface FontOption {
  id: string;
  name: string;
  stack: string;
}

const fallback = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Fonts bundled by @dineflow/ui (via @fontsource), so no external font CDN is needed. */
export const FONT_OPTIONS: FontOption[] = [
  { id: "inter", name: "Inter", stack: `'Inter Variable', ${fallback}` },
  { id: "dm-sans", name: "DM Sans", stack: `'DM Sans Variable', ${fallback}` },
  { id: "instrument-sans", name: "Instrument Sans", stack: `'Instrument Sans Variable', ${fallback}` },
  { id: "outfit", name: "Outfit", stack: `'Outfit Variable', ${fallback}` },
  { id: "space-grotesk", name: "Space Grotesk", stack: `'Space Grotesk Variable', ${fallback}` },
  { id: "fraunces", name: "Fraunces (serif)", stack: `'Fraunces Variable', Georgia, 'Times New Roman', serif` },
  { id: "albert-sans", name: "Albert Sans", stack: `'Albert Sans Variable', ${fallback}` },
  { id: "commissioner", name: "Commissioner", stack: `Commissioner, ${fallback}` },
  { id: "source-code-pro", name: "Source Code Pro", stack: `'Source Code Pro', ui-monospace, monospace` },
  { id: "system", name: "System UI", stack: fallback },
];

export const font = (id: string): string => (FONT_OPTIONS.find((f) => f.id === id) ?? FONT_OPTIONS[0]!).stack;

/** Which option a stack belongs to (for select controls). Falls back to the first. */
export function fontIdOf(stack: string): string {
  return (FONT_OPTIONS.find((f) => f.stack === stack) ?? { id: "custom" }).id;
}
