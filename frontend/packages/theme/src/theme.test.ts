import { describe, expect, it } from "vitest";
import { applyTheme, contrastRatio, contrastReport, defaultTheme, generateRoles, mergeTheme, presets, themeToCssVars, withSeeds } from "./index";

describe("theme", () => {
  it("merges partial patches without losing defaults", () => {
    const t = mergeTheme(defaultTheme, { radius: "crisp", seeds: { primary: "#112233" } });
    expect(t.radius).toBe("crisp");
    expect(t.seeds.primary).toBe("#112233");
    expect(t.seeds.secondary).toBe(defaultTheme.seeds.secondary);
  });

  it("drops invalid values from untrusted JSON", () => {
    const t = mergeTheme(defaultTheme, {
      mode: "neon" as never, radius: "round" as never, density: 99, seeds: { primary: "red" },
      palette: { light: { primary: "javascript:alert(1)" } }, glass: { blur: 9999 },
      branding: { heroImage: "javascript:alert(1)" },
    });
    expect(t.mode).toBe("light");
    expect(t.radius).toBe("pill");
    expect(t.density).toBe(1.2);
    expect(t.seeds.primary).toBe(defaultTheme.seeds.primary);
    expect(t.palette.light.primary).toBe(defaultTheme.palette.light.primary);
    expect(t.glass.blur).toBe(40);
    expect(t.branding.heroImage).toBeUndefined();
  });

  it("emits css variables for every role, radius, font and glass setting", () => {
    const v = themeToCssVars(defaultTheme);
    expect(v["--c-primary"]).toBe("#962305");
    expect(v["--c-surface-container-low"]).toBe("#FCF2EB");
    expect(v["--r-full"]).toBe("9999px");
    expect(v["--font-mono"]).toContain("DM Mono");
    expect(v["--glass-blur"]).toBe("16px");
  });

  it("uses the dark palette in dark mode and changes shape tokens with the radius preset", () => {
    const v = themeToCssVars(mergeTheme(defaultTheme, { mode: "dark", radius: "crisp" }));
    expect(v["--c-background"]).toBe("#17130F");
    expect(v["--r-lg"]).toBe("8px");
  });

  it("regenerates both palettes from new seeds", () => {
    const t = withSeeds(defaultTheme, { primary: "#1B5E20" });
    expect(t.id).toBe("custom");
    expect(t.palette.light.primary).toBe("#1B5E20");
    expect(t.palette.dark.primary).not.toBe(t.palette.light.primary);
  });

  it("applies variables to the document", () => {
    applyTheme(mergeTheme(defaultTheme, { mode: "dark" }));
    expect(document.documentElement.style.getPropertyValue("--c-surface")).toBe("#17130F");
    expect(document.documentElement.dataset.mode).toBe("dark");
  });

  it.each(presets.flatMap((p) => (["light", "dark"] as const).map((m) => [`${p.name} ${m}`, p, m] as const)))(
    "%s palette meets WCAG AA text contrast", (_n, p, m) => {
      const r = p.palette[m];
      const pairs: Array<[string, string, string]> = [
        ["onBackground", r.onBackground, r.background],
        ["onSurface/low", r.onSurface, r.surfaceContainerLow],
        ["onSurface/lowest", r.onSurface, r.surfaceContainerLowest],
        ["onPrimary", r.onPrimary, r.primary],
        ["onPrimaryContainer", r.onPrimaryContainer, r.primaryContainer],
        ["onSecondary", r.onSecondary, r.secondary],
        ["onSecondaryContainer", r.onSecondaryContainer, r.secondaryContainer],
        ["onTertiary", r.onTertiary, r.tertiary],
        ["onTertiaryContainer", r.onTertiaryContainer, r.tertiaryContainer],
        ["onError", r.onError, r.error],
        ["onSurfaceVariant", r.onSurfaceVariant, r.surfaceVariant],
        ["primary on surface (links)", r.primary, r.surfaceContainerLowest],
      ];
      for (const [name, fg, bg] of pairs) expect(contrastRatio(fg, bg), `${p.name} ${m} ${name}`).toBeGreaterThanOrEqual(4.5);
    });

  it("contrastReport flags a failing combination", () => {
    const bad = mergeTheme(defaultTheme, { palette: { light: { onBackground: "#FFF8F4" } } });
    expect(contrastReport(bad).some((r) => !r.ok)).toBe(true);
    expect(generateRoles(defaultTheme.seeds, "light").primary).toBe("#962305");
  });
});
