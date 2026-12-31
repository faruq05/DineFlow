/** The public website: moving around, the demonstrations, and a demo request that really reaches DineFlow. */
import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";

const WEB = "http://localhost:5276";
const API = `${process.env.E2E_API_URL ?? "http://127.0.0.1:8010"}/api/v1`;

test("a visitor looks around on a computer", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto(WEB);
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [link, heading] of [["About", /Reimagining/], ["Contact Us", /talk about/], ["Log In", /Welcome back/], ["Features", /Everything your/], ["How It Works", /From table/]] as const) {
    await nav.getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  await page.goBack();
  await expect(page).toHaveURL(`${WEB}/features`);
  await nav.getByRole("button", { name: "More in How It Works" }).click();
  await nav.getByRole("link", { name: /pricing/i }).click();
  await expect(page).toHaveURL(/how-it-works#pricing/);
  await expect(page.locator("#pricing")).toBeInViewport();

  await page.goto(`${WEB}/how-it-works#ai-assistant`);
  await page.getByRole("button", { name: "I want something spicy and filling" }).click();
  await page.getByRole("button", { name: "Add Kacchi Biryani to the demo cart" }).click();
  await expect(page.getByRole("complementary", { name: "Demo cart" })).toContainText("Kacchi Biryani");
  await page.getByRole("complementary", { name: "Demo cart" }).getByRole("button", { name: "Review order" }).click();
  await page.getByRole("button", { name: "Confirm demo order" }).click();
  await expect(page.getByText("That is the whole order")).toBeVisible();
  expect(problems).toEqual([]);
});

test("a visitor books a demo on a phone and DineFlow staff receive it", async ({ browser, request }) => {
  const stamp = Date.now();
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
  await page.goto(WEB);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Book a Demo" }).last().click();
  await expect(page.getByRole("heading", { name: "Book a demo", exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "Request demo" }).click();
  await expect(page.getByText("Please enter your name.")).toBeVisible();
  await page.getByLabel(/Contact person/).fill("Rina Karim");
  await page.getByLabel(/Restaurant name/).fill(`Web ${stamp}`);
  await page.getByLabel(/^Email/).fill(`web-${stamp}@example.test`);
  await page.getByLabel(/Phone number/).fill("+880 1711 000000");
  await page.getByLabel(/Restaurant type/).selectOption("cafe");
  await page.getByRole("button", { name: "Request demo" }).click();
  await expect(page.getByRole("heading", { name: "Your demo request is in." })).toBeVisible();
  const reference = /W-\d+/.exec(await page.getByRole("status").innerText())?.[0];

  const email = `web-admin-${stamp}@example.test`;
  const command = process.env.E2E_ADMIN_CMD ?? "docker compose -f ../docker/compose.yml exec -T api-e2e php artisan dineflow:make-admin";
  const out = execSync(`${command} ${email}`, { cwd: process.env.E2E_ADMIN_CWD ?? ".", encoding: "utf8" });
  const headers = { Accept: "application/json" };
  const login = await request.post(`${API}/platform/auth/login`, { headers, data: { email, password: /password: (\S+)/.exec(out)?.[1] ?? "" } });
  expect(login.ok(), await login.text()).toBeTruthy();
  const list = await request.get(`${API}/platform/support/inquiries`, { headers: { ...headers, Authorization: `Bearer ${(await login.json()).token}` } });
  expect(await list.text()).toContain(reference);
  expect(await list.text()).toContain(`Web ${stamp}`);
});
