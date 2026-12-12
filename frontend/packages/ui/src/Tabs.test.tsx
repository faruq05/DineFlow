import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@dineflow/theme";
import { Tabs } from "./Tabs";
import { Quantity } from "./Quantity";
import { ThemePanel } from "./ThemePanel";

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

describe("ThemePanel", () => {
  it("applies the chosen preset and primary color to CSS variables app-wide", () => {
    render(<ThemeProvider><ThemePanel /></ThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: /Espresso/ }));
    expect(document.documentElement.dataset.mode).toBe("dark");
    fireEvent.click(screen.getByRole("tab", { name: "Colors" }));
    fireEvent.change(screen.getByLabelText("Primary color", { selector: "input[type=text], input:not([type])" }), { target: { value: "#112233" } });
    expect(document.documentElement.style.getPropertyValue("--df-primary")).toBe("#112233");
  });

  it("keeps invalid hex out of the theme", () => {
    render(<ThemeProvider><ThemePanel /></ThemeProvider>);
    fireEvent.click(screen.getByRole("tab", { name: "Colors" }));
    const before = document.documentElement.style.getPropertyValue("--df-primary");
    fireEvent.change(screen.getByLabelText("Primary color", { selector: "input:not([type=color])" }), { target: { value: "#12" } });
    expect(document.documentElement.style.getPropertyValue("--df-primary")).toBe(before);
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
