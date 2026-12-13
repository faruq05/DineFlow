import { describe, expect, it, vi } from "vitest";
import { bn } from "./bn";

const slots = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join();

describe("translations", () => {
  it("keeps every numbered slot in the Bangla text", () => {
    for (const [en, text] of Object.entries(bn)) expect(slots(text), en).toBe(slots(en));
  });

  it("falls back to English and fills slots", async () => {
    vi.resetModules();
    const { tr, setDefaultLang } = await import("./index");
    expect(tr("Table {0}", "T1")).toBe("Table T1");
    setDefaultLang("bn");
    expect(tr("Table {0}", "T1")).toBe("টেবিল T1");
    expect(tr("Never translated")).toBe("Never translated");
  });
});
