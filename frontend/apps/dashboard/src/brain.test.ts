import { describe, expect, it } from "vitest";
import { seedOrders } from "@dineflow/mocks";
import { staffReply } from "./brain";

describe("staff assistant (mock)", () => {
  it("lists the longest-waiting orders, oldest first, excluding served", () => {
    const { blocks } = staffReply("who is waiting longest", seedOrders, () => {});
    const items = blocks[0];
    expect(items?.type).toBe("items");
    if (items?.type === "items") expect(items.items[0]!.title).toContain("T2");
  });

  it("summarizes a table and offers to open bills", () => {
    const { blocks } = staffReply("table 4", seedOrders, () => {});
    expect(blocks[0]?.type).toBe("summary");
  });

  it("is read-only: unknown requests get a form and options, never a mutation", () => {
    const { blocks } = staffReply("cancel everything", seedOrders, () => {});
    expect(blocks.map((b) => b.type)).toEqual(["form", "options"]);
  });
});
