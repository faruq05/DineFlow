export interface FontOption { id: string; name: string; stack: string }

const fb = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Fonts bundled by @dineflow/ui, so no external font CDN is needed. */
export const DISPLAY_FONTS: FontOption[] = [
  { id: "dm-sans", name: "DM Sans (Default)", stack: `'DM Sans Variable', ${fb}` },
  { id: "outfit", name: "Outfit", stack: `'Outfit Variable', ${fb}` },
  { id: "space-grotesk", name: "Space Grotesk", stack: `'Space Grotesk Variable', ${fb}` },
  { id: "fraunces", name: "Fraunces (serif)", stack: `'Fraunces Variable', Georgia, 'Times New Roman', serif` },
  { id: "inter", name: "Inter", stack: `'Inter Variable', ${fb}` },
];

export const BODY_FONTS: FontOption[] = [
  { id: "instrument-sans", name: "Instrument Sans (Default)", stack: `'Instrument Sans Variable', ${fb}` },
  { id: "dm-sans", name: "DM Sans", stack: `'DM Sans Variable', ${fb}` },
  { id: "inter", name: "Inter", stack: `'Inter Variable', ${fb}` },
];

export const MONO_STACK = `'DM Mono', ui-monospace, SFMono-Regular, Menlo, monospace`;

export const fontIdOf = (options: FontOption[], stack: string): string => options.find((f) => f.stack === stack)?.id ?? "custom";
export const fontStack = (options: FontOption[], id: string): string => (options.find((f) => f.id === id) ?? options[0]!).stack;
