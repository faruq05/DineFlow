import { describe, expect, it } from "vitest";
import { estimateTotals, formatMoney, transitions } from "./index";

describe("mocks", () => {
  it("formats minor units", () => {
    expect(formatMoney(69000)).toContain("690");
  });
  it("estimates totals from config rates", () => {
    const t = estimateTotals(100000);
    expect(t.charges.map((c) => c.amount)).toEqual([5000, 5250]); // service on food, VAT on food + service
    expect(t.total).toBe(110250);
  });
  it("blocks illegal transitions", () => {
    expect(transitions.Served).not.toContain("Preparing");
  });
});
