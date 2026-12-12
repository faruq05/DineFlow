import { describe, expect, it } from "vitest";
import { contrastRatio, defaultTheme, mergeTheme, readableOn, themeToCssVars } from "./index";

describe("theme", () => {
  it("merges partial patches without losing defaults", () => {
    const t = mergeTheme(defaultTheme, { radius: 4, colors: { primary: "#ff0000" } });
    expect(t.radius).toBe(4);
    expect(t.colors.primary).toBe("#ff0000");
    expect(t.colors.surface).toBe(defaultTheme.colors.surface);
  });

  it("emits css variables and derives readable foregrounds", () => {
    const vars = themeToCssVars(mergeTheme(defaultTheme, { colors: { primary: "#111111" } }));
    expect(vars["--df-primary"]).toBe("#111111");
    expect(vars["--df-primary-fg"]).toBe("#ffffff");
  });

  it("clamps unsafe radius and density", () => {
    const vars = themeToCssVars(mergeTheme(defaultTheme, { radius: 999, density: 9 }));
    expect(vars["--df-radius"]).toBe("32px");
    expect(vars["--df-space"]).toBe("1.4");
  });

  it("contrast helpers behave", () => {
    expect(readableOn("#ffffff")).toBe("#111111");
    expect(contrastRatio("#000000", "#ffffff")).toBeGreaterThan(20);
  });
});
