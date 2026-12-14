import { beforeEach, describe, expect, it, vi } from "vitest";

// A plain stand-in for the server API. (A vi.fn that rejects leaves an unhandled rejection in vitest.)
const h = vi.hoisted(() => ({
  calls: [] as unknown[][],
  impl: (async () => ({})) as (...a: unknown[]) => Promise<unknown>,
  Err: class ApiError extends Error { constructor(public status: number, message: string) { super(message); } },
}));
vi.mock("../api", () => ({
  api: (...a: unknown[]) => { h.calls.push(a); return h.impl(...a); },
  // (path, body, onDelta, signal)
  apiStream: (...a: unknown[]) => { h.calls.push(a.slice(0, 2)); return h.impl(...a); },
  ApiError: h.Err,
}));
vi.mock("./cards", () => ({ ItemsCard: () => null, ConfirmCard: () => null }));

import { blocksFor, decider, liveHistory, liveRespond } from "./live";

const open = () => {};
const msg = (id: number, role: "guest" | "assistant", text: string, cards: { id: string }[] = []) => ({ id, role, text, cards });
const answer = (value: unknown) => { h.impl = async () => value; };
const fail = (status: number) => { h.impl = async () => { throw new h.Err(status, "x"); }; };

beforeEach(() => { h.calls.length = 0; });

describe("live assistant client", () => {
  it("posts the guest's message and returns the server's text and dish cards", async () => {
    answer({ message: msg(2, "assistant", "Try the tea.", [{ id: "d1" }]), cart_changed: false });
    const reply = await liveRespond("tok", open, () => {})("Do you have tea?");

    expect(h.calls[0]).toEqual(["/t/tok/assistant/messages", { message: "Do you have tea?", locale: "en" }]);
    expect(reply.blocks.map((b) => b.type)).toEqual(["text", "custom"]);
  });

  it("shows the reply as it arrives, one growing text", async () => {
    h.impl = async (...a) => {
      const delta = a[2] as (t: string) => void;
      delta("Try the tea.");
      delta(" It is hot.");
      return { message: msg(2, "assistant", "Try the tea. It is hot."), cart_changed: false };
    };
    const seen: string[] = [];
    await liveRespond("tok", open, () => {})("tea?", { onText: (t) => seen.push(t) });
    expect(seen).toEqual(["Try the tea.", "Try the tea. It is hot."]);
  });

  it("does not present a stopped reply as an answer", async () => {
    const stop = new AbortController();
    h.impl = async (...a) => { (a[2] as (t: string) => void)("Try the"); stop.abort(); throw new Error("aborted"); };
    const refresh = vi.fn();
    const reply = await liveRespond("tok", open, refresh)("tea?", { signal: stop.signal });
    expect(reply.blocks).toEqual([{ type: "text", text: expect.stringContaining("Stopped") }]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("refreshes the cart when the assistant changed it", async () => {
    const refresh = vi.fn();
    answer({ message: msg(2, "assistant", "Added."), cart_changed: true });
    await liveRespond("tok", open, refresh)("add tea");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("shows a confirm card for a proposed change and sends the guest's decision", async () => {
    answer({ message: { ...msg(2, "assistant", "Please confirm."), action: { id: "a1", summary: "add 1 × Tea" } }, cart_changed: false });
    const reply = await liveRespond("tok", open, () => {})("add tea");
    expect(reply.blocks.map((b) => b.type)).toEqual(["text", "custom"]);

    const refresh = vi.fn();
    answer({ message: msg(3, "assistant", "Done."), cart_changed: true });
    await expect(decider("tok", refresh)("a1", "confirm")).resolves.toBe("Done.");
    expect(h.calls[1]).toEqual(["/t/tok/assistant/actions/a1", { method: "POST", body: { decision: "confirm" }, headers: {} }]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("says plainly when the assistant is unavailable and offers a retry", async () => {
    fail(503);
    const reply = await liveRespond("tok", open, () => {})("hello");
    expect(reply.blocks[0]).toMatchObject({ type: "text", text: expect.stringContaining("not available") });
    expect(reply.blocks[1]).toMatchObject({ type: "options", options: [{ label: "Try again", prompt: "hello" }] });
  });

  it("shows the daily limit without a retry", async () => {
    fail(429);
    const reply = await liveRespond("tok", open, () => {})("hello");
    expect(reply.blocks).toHaveLength(1);
    expect(reply.blocks[0]).toMatchObject({ text: expect.stringContaining("limit") });
  });

  it("rebuilds earlier turns from the saved conversation and skips unanswered messages", async () => {
    answer({ messages: [msg(1, "guest", "hi"), msg(2, "assistant", "Hello!"), msg(3, "guest", "unanswered")] });
    const turns = await liveHistory("tok", open)();
    expect(turns).toHaveLength(1);
    expect(turns[0]?.ask).toBe("hi");
    expect(blocksFor(msg(2, "assistant", "Hello!"), open)).toHaveLength(1);
  });
});
