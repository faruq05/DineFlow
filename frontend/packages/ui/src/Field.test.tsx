import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "./Field";

describe("Field password toggle", () => {
  it("masks the value, then shows it with the same label", () => {
    render(<Field label="Password" type="password" defaultValue="secret-1" />);
    const input = screen.getByLabelText("Password") as HTMLInputElement;
    expect(input.type).toBe("password");

    const toggle = screen.getByRole("button", { name: "Show characters" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);

    expect(input.type).toBe("text");
    expect(screen.getByRole("button", { name: "Hide characters" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByLabelText("Password")).toBe(input);
  });

  it("leaves non-password fields alone", () => {
    render(<Field label="Email" type="email" />);
    expect(screen.queryByRole("button", { name: /password/i })).toBeNull();
    expect((screen.getByLabelText("Email") as HTMLInputElement).type).toBe("email");
  });
});
