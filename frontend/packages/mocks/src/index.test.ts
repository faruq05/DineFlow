import { describe, expect, it } from "vitest";
import { estimateTotals, formatMoney, transitions } from "./index";

describe("mocks", () => {
  it("formats minor units", () => {
    expect(formatMoney(69000)).toContain("690");
  });
  it("estimates totals from config rates", () => {
    const t = estimateTotals(100000);
    expect(t.total).toBe(t.subtotal + t.service + t.tax);
  });
  it("blocks illegal transitions", () => {
    expect(transitions.Served).not.toContain("Preparing");
  });
});
