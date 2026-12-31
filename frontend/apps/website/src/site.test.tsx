import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { portalUrl, type Site } from "./api";
import { cartTotals, DISHES, EXCHANGES } from "./demo";
import { render as prerender } from "./entry-server";
import { FAQ } from "./faq";
import { body, check, EMPTY } from "./form";
import { routes } from "./routes";
import { NAV, PAGES } from "./site";

const SITE: Site = {
  plans: [{ name: "Table", description: null, features: ["ai_waiter"], prices: { month: 123400 }, limits: { tables: 7, staff_accounts: null } }], currency: "BDT",
  catalog: { limits: { tables: "Tables", staff_accounts: "Staff accounts" }, features: { ai_waiter: "AI waiter" } },
  contact: { email: null, phone: null, address: null, hours: null }, portals: { restaurant: "http://localhost:5174", platform: "http://localhost:5175" },
};
const reply = (status: number, data: unknown) => Promise.resolve(new Response(JSON.stringify(data), { status }));
const send = vi.fn<(init: RequestInit) => Promise<Response>>();

beforeAll(() => {
  window.matchMedia = ((query: string) => ({ matches: query.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  window.scrollTo = () => {};
  Element.prototype.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => { send.mockReset(); vi.stubGlobal("fetch", (url: string, init: RequestInit) => (url.endsWith("/inquiries") ? send(init) : reply(200, { data: SITE }))); });
afterEach(cleanup);
const open = (path: string) => render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

describe("pages", () => {
  it("prerenders every page with one heading, and every link and anchor leads somewhere", async () => {
    const html = new Map<string, Document>();
    for (const p of PAGES) html.set(p.path, new DOMParser().parseFromString(await prerender(p.path), "text/html"));
    for (const [path, doc] of html) {
      expect(doc.querySelectorAll("h1").length, path).toBe(1);
      for (const a of doc.querySelectorAll("a[href]")) {
        const to = new URL(a.getAttribute("href")!, `http://x${path}`);
        if (to.host !== "x") continue;
        const target = html.get(to.pathname);
        expect(target, `${path} links to ${to.pathname}`).toBeDefined();
        if (to.hash) expect(target!.getElementById(to.hash.slice(1)), `${path} links to ${to.pathname}${to.hash}`).not.toBeNull();
      }
    }
    expect(NAV.map((n) => n.label)).toEqual(["Home", "About", "Features", "How It Works", "Contact Us", "Log In"]);
    expect(await prerender("/nowhere")).toContain("not on our floor plan");
  });

  it("describes each page differently, within the length search results show", () => {
    expect(new Set(PAGES.map((p) => p.title)).size).toBe(PAGES.length);
    expect(new Set(PAGES.map((p) => p.description)).size).toBe(PAGES.length);
    for (const p of PAGES) expect(p.description.length, p.path).toBeLessThanOrEqual(170);
  });

  it("shows the plans the server sends, not built-in ones", async () => {
    open("/how-it-works");
    expect(await screen.findByRole("heading", { name: "Table" })).toBeTruthy();
    expect(document.body.textContent).toContain("1,234");
  });

  it("points each portal at its own sign-in", async () => {
    open("/login");
    expect((await screen.findByRole("link", { name: /Continue to sign in/ })).getAttribute("href")).toBe("http://localhost:5174/");
    fireEvent.click(screen.getByRole("tab", { name: /Platform Admin/ }));
    expect(screen.getByRole("link", { name: /Continue to sign in/ }).getAttribute("href")).toBe("http://localhost:5175/");
    expect(portalUrl("http://localhost:5174", "192.168.0.5")).toBe("http://192.168.0.5:5174/");
    expect(portalUrl("https://staff.example.com", "www.example.com")).toBe("https://staff.example.com/");
  });
});

describe("questions", () => {
  it("searches and opens answers", () => {
    open("/features");
    fireEvent.change(screen.getByLabelText("Search questions"), { target: { value: "vat" } });
    const shown = FAQ.filter((f) => /vat/i.test(f.q + f.a)).length;
    expect(shown).toBeGreaterThan(0);
    expect(screen.getByText(`${shown} questions shown`)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search questions"), { target: { value: "zzz" } });
    expect(screen.getByText("No answer matches that yet.")).toBeTruthy();
  });
});

describe("AI demo", () => {
  it("adds what was asked for and takes the order through", async () => {
    open("/");
    fireEvent.click(await screen.findByRole("button", { name: "I want something spicy and filling" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add Kacchi Biryani to the demo cart" }));
    fireEvent.click(screen.getByRole("button", { name: /Review order \(1\)/ }));
    expect(screen.getByText("Review your order")).toBeTruthy();
  });
  it("only shows dishes from the sample menu, with charges in the order the product uses", () => {
    const known = new Set(DISHES.map((d) => d.slug));
    for (const e of EXCHANGES) for (const s of [...e.show, ...Object.keys(e.add ?? {})]) expect(known.has(s), s).toBe(true);
    expect(cartTotals({ "kacchi-biryani": 1, "mango-lassi": 2 }).total).toBe(85995); // 780 + 5% service, then 5% VAT on 819
  });
});

describe("contact form", () => {
  const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const fillAll = () => { fill(/Your name/, "Rina"); fill(/^Email/, "rina@example.test"); fill(/^Message/, "Please call me about tables."); };

  it("marks missing fields and sends nothing", () => {
    open("/contact#contact");
    fireEvent.click(screen.getByRole("button", { name: /Send message/ }));
    expect(screen.getByText("Please enter your name.")).toBeTruthy();
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps the text after a failure and retries with the same key", async () => {
    open("/contact?topic=subscription&plan=Table#contact");
    await waitFor(() => expect((screen.getByLabelText(/^Message/) as HTMLTextAreaElement).value).toContain("Table plan"));
    fillAll();
    send.mockRejectedValueOnce(new TypeError("offline")).mockReturnValueOnce(reply(201, { data: { reference: "W-00042" } }));
    fireEvent.click(screen.getByRole("button", { name: /Send message/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not reach");
    expect((screen.getByLabelText(/Your name/) as HTMLInputElement).value).toBe("Rina");
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByText("W-00042")).toBeTruthy();
    const [a, b] = send.mock.calls.map(([init]) => init);
    expect((a!.headers as Record<string, string>)["Idempotency-Key"]).toBe((b!.headers as Record<string, string>)["Idempotency-Key"]);
    expect(JSON.parse(String(b!.body))).toEqual({ kind: "contact", topic: "subscription", name: "Rina", email: "rina@example.test", message: "Please call me about tables." });
  });

  it("shows the server's own field messages", async () => {
    open("/contact#contact");
    fillAll();
    send.mockReturnValueOnce(reply(422, { errors: { email: ["That address was refused."] } }));
    fireEvent.click(screen.getByRole("button", { name: /Send message/ }));
    expect(await screen.findByText("That address was refused.")).toBeTruthy();
  });

  it("has the same rules as the server", () => {
    expect(check("demo", "phone", "")).not.toBe("");
    expect(check("contact", "phone", "")).toBe("");
    expect(check("demo", "phone", "+880 1711-000000")).toBe("");
    expect(check("demo", "branches", "0")).not.toBe("");
    expect(check("contact", "message", "short")).not.toBe("");
    expect(body("demo", { ...EMPTY, name: " Rina ", branches: "2" })).toEqual({ kind: "demo", name: "Rina", branches: 2 });
  });
});
