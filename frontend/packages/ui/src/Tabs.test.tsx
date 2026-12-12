import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Tabs } from "./Tabs";
import { Quantity } from "./Quantity";

describe("Tabs", () => {
  it("moves selection with arrow keys", () => {
    const onChange = vi.fn();
    render(<Tabs label="x" value="a" onChange={onChange} items={[{ id: "a", label: "A" }, { id: "b", label: "B" }]} />);
    fireEvent.keyDown(screen.getByRole("tablist"), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("b");
  });
});

describe("Quantity", () => {
  it("respects min and max", () => {
    const onChange = vi.fn();
    render(<Quantity label="Burger" value={1} min={1} max={2} onChange={onChange} />);
    expect((screen.getByLabelText("Decrease Burger") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Increase Burger"));
    expect(onChange).toHaveBeenCalledWith(2);
  });
});
