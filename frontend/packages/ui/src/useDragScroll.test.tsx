import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useDragScroll } from "./useDragScroll";

function Row({ onPress }: { onPress: () => void }) {
  const { ref, props } = useDragScroll<HTMLUListElement>();
  return <ul ref={ref} {...props} aria-label="row"><li><button type="button" onClick={onPress}>Add</button></li></ul>;
}

const mouse = { pointerType: "mouse", button: 0, pointerId: 1 };

describe("useDragScroll", () => {
  it("scrolls a row when the mouse drags it, and does not press the button it ends on", () => {
    Element.prototype.setPointerCapture = () => {};
    const press = vi.fn();
    render(<Row onPress={press} />);
    const row = screen.getByLabelText("row");
    row.scrollLeft = 100;

    fireEvent.pointerDown(row, { ...mouse, clientX: 200 });
    fireEvent.pointerMove(row, { ...mouse, clientX: 150 });
    expect(row.scrollLeft).toBe(150);
    fireEvent.pointerUp(row, mouse);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(press).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Add" })); // a plain click still works
    expect(press).toHaveBeenCalledTimes(1);
  });
});
