import { describe, expect, it } from "vitest";
import { menu } from "@dineflow/mocks";
import { parse, respond } from "./engine";

describe("assistant engine (mock)", () => {
  it("parses diet, category and budget", () => {
    const p = parse("spicy rice under 700", menu);
    expect(p.tags).toEqual(["spicy"]);
    expect(p.category).toBe("Biryani & Rice");
    expect(p.maxPrice).toBe(70000);
  });

  it("recommends only available items within budget, by id", () => {
    const { blocks } = respond("vegetarian under 400", menu);
    const items = blocks.find((b) => b.kind === "items");
    expect(items?.kind === "items" && items.itemIds.length).toBeGreaterThan(0);
    if (items?.kind === "items") {
      for (const id of items.itemIds) {
        const m = menu.find((x) => x.id === id)!;
        expect(m.available).toBe(true);
        expect(m.price).toBeLessThanOrEqual(40000);
        expect(m.tags).toContain("vegetarian");
      }
    }
  });

  it("never offers a sold-out dish", () => {
    const { blocks } = respond("chocolate dessert", menu);
    expect(JSON.stringify(blocks)).not.toContain('"i6"');
  });

  it("offers helpful structured actions for bill and waiter", () => {
    expect(respond("can I get the bill", menu).blocks.some((b) => b.kind === "actions")).toBe(true);
    expect(respond("call a waiter", menu).blocks.some((b) => b.kind === "actions")).toBe(true);
  });

  it("answers order-status questions with a progress block", () => {
    expect(respond("where is my order", menu).blocks.some((b) => b.kind === "progress")).toBe(true);
    expect(respond("show my cart", menu).blocks.some((b) => b.kind === "cart")).toBe(true);
  });

  it("falls back gracefully when nothing matches", () => {
    const { blocks } = respond("gluten free halal dessert under 100", menu);
    expect(blocks[0]?.kind).toBe("text");
  });
});
