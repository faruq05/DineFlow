import { expect, it } from "vitest";
import { setTimeZone, today } from "./kit";

it("gives the restaurant's date, not the device's", () => {
  setTimeZone("Asia/Dhaka");
  expect(today(new Date("2026-12-22T19:00:00Z"))).toBe("2026-12-23");
});
