import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@dineflow/ui";

const h = vi.hoisted(() => ({ calls: [] as [string, { method?: string; body?: Record<string, unknown> } | undefined][] }));
const settings = {
  enabled: true, name: "Chef AI", greeting: "", preset: "friendly", tone: "friendly", length: "concise", greeting_style: "warm",
  language: "auto", empathy: "standard", recommendations: "balanced", upsell: "gentle", custom_instructions: "",
};
const config = {
  published: settings, published_version: null, draft: null, defaults: settings, instructions_max: 1500,
  presets: { professional: { tone: "professional", upsell: "off" } },
};
vi.mock("../api", () => ({
  api: async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
    h.calls.push([path, options]);
    if (path.endsWith("/usage")) return { today: { ok: 3, failed: 1 }, conversations: 2 };
    if (path.endsWith("/draft")) return { ...config, draft: options?.body };
    return config;
  },
}));

import { AiWaiter } from "./AiWaiter";

beforeEach(() => { h.calls.length = 0; });
afterEach(cleanup);

describe("AI Waiter control center", () => {
  it("shows real counts and saves a preset as a draft", async () => {
    render(<ToastProvider><AiWaiter /></ToastProvider>);
    expect(await screen.findByText("1 failed")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Personality & behaviour" }));
    fireEvent.click(screen.getByRole("radio", { name: /Professional & efficient/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(h.calls.some(([p]) => p === "/dashboard/assistant/config/draft")).toBe(true));
    const saved = h.calls.find(([p]) => p === "/dashboard/assistant/config/draft")?.[1];
    expect(saved).toMatchObject({ method: "PUT", body: { preset: "professional", tone: "professional", upsell: "off" } });
    expect(await screen.findByText("Unpublished draft")).toBeTruthy();
  });
});
