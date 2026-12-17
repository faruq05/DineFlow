import { beforeAll, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Assistant } from "./Assistant";

const props = {
  title: "Test assistant", note: "demo", greeting: "Hi", storageKey: "t.assist",
  quickStarts: [{ icon: "spark" as const, label: "Ask a thing", prompt: "thing" }],
  respond: (p: string) => ({ understood: ["Thing"], blocks: [{ type: "text" as const, text: `You asked ${p}` }, { type: "steps" as const, title: "Progress", steps: ["A", "B", "C"], current: 1 }] }),
};

// jsdom lacks these browser APIs.
beforeAll(() => {
  Element.prototype.scrollTo = () => {};
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
});

describe("Assistant", () => {
  it("opens from the orb and answers with structured blocks and understood chips", async () => {
    render(<Assistant {...props} />);
    fireEvent.pointerDown(screen.getByRole("button", { name: /Open Test assistant/ }), { button: 0, clientX: 5, clientY: 5, pointerId: 1 });
    fireEvent.pointerUp(screen.getByRole("button", { name: /Open Test assistant/ }), { pointerId: 1 });
    fireEvent.click(await screen.findByRole("button", { name: "Ask a thing" }));
    expect(await screen.findByText("You asked thing", {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByLabelText("Understood as").textContent).toContain("Thing");
    expect(screen.getByRole("list", { name: "Progress" })).toBeTruthy();
  });

  it("minimizes on Escape and keeps the orb available", async () => {
    render(<Assistant {...props} />);
    const orb = screen.getByRole("button", { name: /Open Test assistant/ });
    fireEvent.pointerDown(orb, { button: 0, pointerId: 1 }); fireEvent.pointerUp(orb, { pointerId: 1 });
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("button", { name: /Open Test assistant/ })).toBeTruthy();
  });

  it("shows earlier turns when the panel opens", async () => {
    const loadHistory = () => Promise.resolve([{ ask: "earlier question", blocks: [{ type: "text" as const, text: "earlier answer" }] }]);
    render(<Assistant {...props} loadHistory={loadHistory} />);
    const orb = screen.getByRole("button", { name: /Open Test assistant/ });
    fireEvent.pointerDown(orb, { button: 0, pointerId: 1 }); fireEvent.pointerUp(orb, { pointerId: 1 });
    expect(await screen.findByText("earlier question")).toBeTruthy();
    expect(screen.getByText("earlier answer")).toBeTruthy();
  });

  it("keeps the chat and the draft while minimised, and introduces itself first", async () => {
    render(<Assistant {...props} intro="I can help with the menu." request={{ id: 1, text: "", quiet: true }} />);
    expect(await screen.findByText("I can help with the menu.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ask a thing" }));
    expect(await screen.findByText("You asked thing", {}, { timeout: 2000 })).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "half typed" } });
    fireEvent.click(screen.getByRole("button", { name: "Minimize assistant" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const orb = screen.getByRole("button", { name: /Open Test assistant/ });
    fireEvent.pointerDown(orb, { button: 0, pointerId: 1 }); fireEvent.pointerUp(orb, { pointerId: 1 });
    expect(await screen.findByText("You asked thing")).toBeTruthy();
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("half typed");
  });
});
