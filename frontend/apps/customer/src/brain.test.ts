import { describe, expect, it } from "vitest";
import { menu } from "@dineflow/mocks";
import { replyTo, type DinerContext } from "./brain";

const ctx: DinerContext = { menu, cart: [], order: null };

describe("mock diner assistant", () => {
  it("never answers allergen questions from the menu", () => {
    expect(replyTo("is the burger ok with a nut allergy?", ctx).kind).toBe("text");
  });

  it("filters by budget and leaves sold-out dishes out", () => {
    const r = replyTo("something under 400 taka", ctx);
    expect(r.kind).toBe("picks");
    if (r.kind !== "picks") return;
    expect(r.items.every((m) => m.available && m.price <= 40000)).toBe(true);
  });

  it("filters by diet", () => {
    const r = replyTo("show vegetarian food", ctx);
    expect(r.kind === "picks" && r.items.every((m) => m.tags.includes("vegetarian"))).toBe(true);
  });

  it("does not invent an order status", () => {
    expect(replyTo("where is my order", ctx).kind).toBe("text");
    expect(replyTo("where is my order", { ...ctx, order: { number: "#1", status: "Preparing" } })).toMatchObject({ kind: "order", current: 2 });
  });
});
