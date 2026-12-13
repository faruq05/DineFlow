/** The M1 journey: scan the table code, order, cook, serve, take cash, table closed. */
import { expect, test, type APIRequestContext } from "@playwright/test";

const API = `${process.env.E2E_API_URL ?? "http://127.0.0.1:8010"}/api/v1`;
const STAFF = "http://localhost:5274";

/** A fresh restaurant with one dish and one table, so runs never affect each other. */
async function newRestaurant(request: APIRequestContext) {
  const stamp = Date.now();
  const email = `e2e-${stamp}@example.test`;
  const password = `e2e-password-${stamp}`;
  const post = async (path: string, data: object, token?: string) => {
    const r = await request.post(`${API}${path}`, { data, headers: { Accept: "application/json", ...(token && { Authorization: `Bearer ${token}` }) } });
    expect(r.ok(), `${path} → ${r.status()} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
  const { token } = await post("/auth/signup", { restaurant_name: `E2E ${stamp}`, name: "E2E Owner", email, password });
  const category = await post("/dashboard/menu/categories", { name_en: "Mains" }, token);
  await post("/dashboard/menu/items", { menu_category_id: (category.data ?? category).id, name_en: "Test Biryani", price_minor: 25000 }, token);
  const table = await post("/dashboard/tables", { name: "T1", capacity: 4 }, token);
  const qr = await post(`/dashboard/tables/${table.data.id}/qr`, {}, token);
  return { email, password, qrUrl: qr.qr_url as string };
}

test("scan, order, kitchen, bill and table close", async ({ browser, request }) => {
  const shop = await newRestaurant(request);
  const diner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const staff = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();

  await test.step("without a table code there is only the scan message", async () => {
    await diner.goto("http://localhost:5273");
    await expect(diner.getByRole("heading", { name: /Scan your table.s QR code to order/ })).toBeVisible();
    await expect(diner.getByRole("button", { name: /Start ordering/ })).toHaveCount(0);
  });

  await test.step("diner scans the code and orders", async () => {
    await diner.goto(shop.qrUrl);
    await diner.getByRole("button", { name: /Start ordering/ }).click();
    await diner.getByRole("button", { name: "Add Test Biryani" }).first().click();
    await diner.getByRole("button", { name: /View (basket|shared cart)/ }).click();
    await diner.getByRole("button", { name: "Continue to billing" }).click();
    await diner.getByLabel("Full name").fill("E2E Guest");
    await diner.getByLabel("Mobile number").fill(`017${String(Date.now()).slice(-8)}`); // a new number each run: codes are capped per phone
    await diner.getByRole("button", { name: "Send verification code" }).click();
    const code = /Your code is (\d{6})/.exec((await diner.getByText(/Your code is \d{6}/).textContent()) ?? "")?.[1] ?? "";
    await diner.getByLabel("6-digit code").fill(code);
    await diner.getByRole("button", { name: "Verify and confirm order" }).click();
    await expect(diner.getByText("Waiting for the restaurant to accept it.")).toBeVisible();
  });

  await test.step("kitchen cooks and serves it", async () => {
    await staff.goto(STAFF);
    await staff.getByLabel("Email").fill(shop.email);
    await staff.getByLabel("Password").fill(shop.password);
    await staff.getByRole("button", { name: "Clock in" }).click();
    await staff.getByRole("link", { name: /Kitchen display/ }).first().click();
    for (const action of ["Accept order", "Start preparing", "Mark ready", "Mark served"]) {
      await staff.getByRole("button", { name: action }).click();
    }
    await expect(diner.getByText("Enjoy your meal!")).toBeVisible();
    await diner.getByRole("button", { name: "Pay with cash" }).click();
  });

  await test.step("cashier takes cash and the table closes", async () => {
    await staff.getByRole("link", { name: /Cashier/ }).first().click();
    staff.once("dialog", (dialog) => void dialog.accept()); // "Record the cash and close the table?"
    await staff.getByRole("button", { name: /Settle cash/ }).click();
    await expect(staff.getByText("No open tables. Everything is settled.")).toBeVisible();
    await expect(diner.getByRole("button", { name: "Save or print receipt" })).toBeVisible();
  });
});
