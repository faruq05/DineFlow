// Captures Platform Admin screens for the handbook. Reads the local, git-ignored file; never prints the password.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire("E:/projects/DineFlow/frontend/package.json")("@playwright/test");
const local = readFileSync("E:/projects/DineFlow/scripts/platform-demo.local.txt", "utf8");
const pass = local.match(/password:\s*(\S+)/i)?.[1];
if (!pass) throw new Error("local file format not recognised");
const email = "superadmin@platform.demo.dineflow.test";
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1366, height: 860 } });
await page.goto("http://localhost:5175/");
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password", { exact: true }).fill(pass);
await page.locator("button[type=submit]").first().click();
await page.waitForFunction(() => !location.pathname.startsWith("/login"), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(1500);
const routes = ["", "restaurants", "subscriptions", "plans", "invoices", "finance", "profit", "shareholders", "accounts", "usage", "monitoring", "ai", "messaging", "support", "access", "settings", "activity"];
for (const r of routes) {
  await page.goto(`http://localhost:5175/${r}`, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: `../docs/handbook/platform-screens/${r || "overview"}.png` });
}
await browser.close();
console.log("captured", routes.length);
