import { describe, expect, it } from "vitest";
import { clampToViewport } from "./useDraggable";

describe("clampToViewport", () => {
  const size = { w: 300, h: 400 };
  const view = { w: 1000, h: 800 };

  it("keeps the panel on screen", () => {
    expect(clampToViewport({ x: -50, y: 9999 }, size, view)).toEqual({ x: 8, y: 392 });
  });

  it("pins to the edge gap when the window is smaller than the panel", () => {
    expect(clampToViewport({ x: 100, y: 100 }, size, { w: 200, h: 200 })).toEqual({ x: 8, y: 8 });
  });
});
