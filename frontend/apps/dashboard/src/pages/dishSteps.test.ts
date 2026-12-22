import { describe, expect, it } from "vitest";
import { nextDishStep } from "./dishSteps";

describe("nextDishStep", () => {
  it("starts with cooking, then ready, then serving, one unit group at a time", () => {
    expect(nextDishStep({ qty: 3, preparing: 0, ready: 0, served: 0 })).toEqual({ to: "preparing", left: 3 });
    expect(nextDishStep({ qty: 3, preparing: 3, ready: 1, served: 0 })).toEqual({ to: "ready", left: 2 });
    expect(nextDishStep({ qty: 3, preparing: 3, ready: 3, served: 1 })).toEqual({ to: "served", left: 2 });
  });

  it("is null once every unit is served", () => {
    expect(nextDishStep({ qty: 2, preparing: 2, ready: 2, served: 2 })).toBeNull();
  });
});
