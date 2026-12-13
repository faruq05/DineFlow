import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, createApi, newKey } from "./index";

const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });
afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("sends the staff token and JSON body", async () => {
    const fetch = reply(200, { ok: 1 });
    vi.stubGlobal("fetch", fetch);
    await createApi(() => "abc")("/me", { method: "POST", body: { a: 1 } });
    expect(fetch.mock.calls[0]![0]).toBe("/api/v1/me");
    expect(fetch.mock.calls[0]![1].headers).toMatchObject({ Authorization: "Bearer abc", "Content-Type": "application/json" });
  });

  it("shows validation messages but never server errors", async () => {
    vi.stubGlobal("fetch", reply(422, { errors: { phone: ["Bad phone"] } }));
    await expect(createApi()("/x")).rejects.toEqual(new ApiError(422, "Bad phone"));
    vi.stubGlobal("fetch", reply(500, { message: "SQLSTATE secret" }));
    await expect(createApi()("/x")).rejects.toThrow("Something went wrong");
  });

  it("makes 32-character keys", () => expect(newKey()).toMatch(/^[0-9a-f]{32}$/));
});
