// Captures dashboard screens for the handbook. Reads the local seed file; never prints credentials.
import { createRequire } from "node:module";
const { chromium } = createRequire("E:/projects/DineFlow/frontend/package.json")("@playwright/test");
import { readFileSync } from "node:fs";
const seed = readFileSync("C:/Users/User/urbanplate-seed-output.txt", "utf8");
const row = [...seed.matchAll(/([\w.+-]+@urbanplate\.test)[^\n]*?password[^\n:]*:\s*(\S+)/gi)].find((m) => m[1].startsWith("owner"));
const owner = row?.[1];
const pass = row?.[2];
if (!owner || !pass) throw new Error("seed file format not recognised");
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1366, height: 860 }, deviceScaleFactor: 1 });
await page.goto("http://localhost:5174/");
await page.getByLabel("Email").fill(owner);
await page.getByLabel("Password", { exact: true }).fill(pass);
await page.locator("button[type=submit]").first().click();
await page.waitForURL(/\/overview/, { timeout: 30000 });
const routes = ["overview","tables","take-order","kitchen","orders","bills","history","cancellations","menu","offers","coupons","ai-waiter","qr","settings","report","reviews","alerts","activity","help/support","help/subscription"];
const done = [];
for (const r of routes) {
  await page.goto(`http://localhost:5174/${r}`, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForTimeout(600);
  const file = `../docs/handbook/screens/${r.replace(/\//g, "-")}.png`;
  await page.screenshot({ path: file, fullPage: false });
  done.push(r);
}
await browser.close();
console.log("captured", done.length, "screens");
