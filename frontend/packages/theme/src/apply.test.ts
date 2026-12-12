import { describe, expect, it } from "vitest";
import { contrastRatio, defaultTheme, mergeTheme, presets, readableOn, setMode, themeToCssVars } from "./index";

describe("theme", () => {
  it("merges partial patches without losing defaults", () => {
    const t = mergeTheme(defaultTheme, { radius: 4, colors: { primary: "#ff0000" } });
    expect(t.radius).toBe(4);
    expect(t.colors.primary).toBe("#ff0000");
    expect(t.colors.secondary).toBe(defaultTheme.colors.secondary);
  });

  it("emits css variables and derives readable foregrounds", () => {
    const vars = themeToCssVars(mergeTheme(defaultTheme, { colors: { primary: "#111111", secondary: "#ffffff" } }));
    expect(vars["--df-primary-fg"]).toBe("#ffffff");
    expect(vars["--df-secondary-fg"]).toBe("#111111");
  });

  it("clamps unsafe radius, density, border and glass", () => {
    const vars = themeToCssVars(mergeTheme(defaultTheme, { radius: 999, density: 9, borderWidth: 40, glass: { blur: 500 } }));
    expect(vars["--df-radius"]).toBe("32px");
    expect(vars["--df-space"]).toBe("1.4");
    expect(vars["--df-glass-blur"]).toBe("40px");
    expect(vars["--df-border-width"]).toBe("3px");
  });

  it("ignores an invalid mode from untrusted JSON", () => {
    expect(mergeTheme(defaultTheme, { mode: "neon" as never }).mode).toBe("light");
  });

  it("switches mode while keeping brand colors", () => {
    const dark = setMode(defaultTheme, "dark");
    expect(dark.mode).toBe("dark");
    expect(dark.colors.primary).toBe(defaultTheme.colors.primary);
    expect(contrastRatio(dark.colors.foreground, dark.colors.background)).toBeGreaterThan(7);
  });

  it("contrast helpers behave", () => {
    expect(readableOn("#ffffff")).toBe("#111111");
    expect(contrastRatio("#000000", "#ffffff")).toBeGreaterThan(20);
  });

  it.each(presets.map((p) => [p.name, p] as const))("%s preset is accessible (WCAG AA)", (_n, p) => {
    const c = p.colors;
    const vars = themeToCssVars(p);
    expect(contrastRatio(c.foreground, c.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.foreground, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.muted, c.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.muted, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars["--df-primary-fg"]!, c.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(vars["--df-secondary-fg"]!, c.secondary)).toBeGreaterThanOrEqual(4.5);
  });
});
