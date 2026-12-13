import { describe, expect, it } from "vitest";
import { estimateTotals, formatMoney, transitions, dishPrice, missingGroup, startingPrice, togglePick } from "./index";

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

describe("dish options", () => {
  const size = { id: "s", label: "Size", min: 1, max: 1, priceMode: "base" as const, choices: [{ id: "h", label: "Half", price: 18000 }, { id: "f", label: "Full", price: 32000 }] };
  const top = { id: "t", label: "Toppings", min: 0, max: 2, priceMode: "add" as const, choices: ["a", "b", "c"].map((id) => ({ id, label: id, price: 1000 })) };

  it("lets a size replace the price and adds the rest", () => {
    expect(dishPrice(30000, [size, top], { s: ["h"], t: ["a", "b"] })).toBe(20000);
    expect(dishPrice(30000, [size, top], {})).toBe(18000);
    expect(startingPrice({ price: 30000, options: [top, size] })).toEqual({ price: 18000, from: true });
  });

  it("keeps picks within the group's limits", () => {
    expect(togglePick({ t: ["a", "b"] }, top, "c").t).toEqual(["a", "b"]);
    expect(togglePick({ s: ["h"] }, size, "h").s).toEqual(["h"]);
    expect(togglePick({ s: ["h"] }, size, "f").s).toEqual(["f"]);
    expect(missingGroup([size, top], {})?.id).toBe("s");
  });
});
