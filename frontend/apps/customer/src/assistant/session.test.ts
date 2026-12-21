// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useChatSession } from "./session";

beforeEach(() => sessionStorage.clear());

const start = (paid: string[] = []) => renderHook(({ p }) => useChatSession("tok", p), { initialProps: { p: paid } });

describe("the dining session of one tab", () => {
  it("keeps its chat and its welcome across a reload", () => {
    const first = start();
    act(() => first.result.current.markWelcomed());
    const again = start();
    expect(again.result.current.id).toBe(first.result.current.id);
    expect(again.result.current.welcomed).toBe(true);
  });

  it("is new in a new tab", () => {
    const first = start().result.current.id;
    sessionStorage.clear(); // what closing the tab does
    expect(start().result.current.id).not.toBe(first);
  });

  it("starts over once the bill is paid, and only once", () => {
    const hook = start(["old"]);
    const before = hook.result.current.id;
    act(() => hook.result.current.markWelcomed());
    hook.rerender({ p: ["old", "new"] });
    expect(hook.result.current.id).not.toBe(before);
    expect(hook.result.current.welcomed).toBe(false);
    const after = hook.result.current.id;
    hook.rerender({ p: ["old", "new"] });
    expect(hook.result.current.id).toBe(after);
  });
});
