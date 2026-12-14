/** The owner's AI Waiter control center, and what guests see after publishing. No model is called. */
import { expect, test, type APIRequestContext } from "@playwright/test";

const API = `${process.env.E2E_API_URL ?? "http://127.0.0.1:8010"}/api/v1`;
const STAFF = "http://localhost:5274";

async function newRestaurant(request: APIRequestContext) {
  const stamp = Date.now();
  const email = `e2e-ai-${stamp}@example.test`;
  const password = `e2e-password-${stamp}`;
  const r = await request.post(`${API}/auth/signup`, { data: { restaurant_name: `E2E AI ${stamp}`, name: "E2E Owner", email, password }, headers: { Accept: "application/json" } });
  expect(r.ok()).toBeTruthy();
  return { email, password };
}

test("the owner sets the AI waiter up, publishes and restores", async ({ page, request }, info) => {
  const shop = await newRestaurant(request);
  const errors: string[] = [];
  page.on("response", (r) => { if (r.url().includes("/dashboard/assistant") && !r.ok()) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(STAFF);
  await page.getByLabel("Email").fill(shop.email);
  await page.getByLabel("Password").fill(shop.password);
  await page.getByRole("button", { name: "Clock in" }).click();
  await page.getByRole("link", { name: "AI Waiter" }).first().click();
  await expect(page.getByText("Live settings")).toBeVisible();
  await shot("overview");

  await test.step("a preset is saved, published and versioned", async () => {
    await page.getByRole("tab", { name: "Personality & behaviour" }).click();
    await page.getByLabel("Assistant name").fill("Rafi");
    await page.getByRole("radio", { name: /Professional & efficient/ }).click();
    await expect(page.getByLabel("Assistant name")).toHaveValue("Rafi");
    await expect(page.getByRole("radio", { name: /Professional & efficient/ })).toHaveAttribute("aria-checked", "true");
    await shot("behaviour");
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Published. Guests get these settings now.")).toBeVisible();

    await page.getByRole("tab", { name: "Custom instructions" }).click();
    await page.getByRole("textbox", { name: "Custom instructions" }).fill("Call guests sir or madam.");
    await page.getByRole("button", { name: "Publish" }).click();
    await expect(page.getByText("Version 2")).toBeVisible();
    await page.getByRole("button", { name: "Restore version 1" }).click();
    await expect(page.getByRole("textbox", { name: "Custom instructions" })).toHaveValue("");
    await expect(page.getByText("Unpublished draft")).toBeVisible();
    await shot("instructions");
  });

  await test.step("every other section opens", async () => {
    for (const [tab, text] of [["Context & memory", "How long it keeps it"], ["AI Playground", "Real model, test cart"], ["Conversations", "No guest conversations yet."], ["Usage", "Recent errors"]] as const) {
      await page.getByRole("tab", { name: tab }).click();
      await expect(page.getByText(text).first()).toBeVisible();
      await shot(tab.split(" ")[0]!.toLowerCase());
    }
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await shot("phone");
  });
  expect(errors).toEqual([]);
});
