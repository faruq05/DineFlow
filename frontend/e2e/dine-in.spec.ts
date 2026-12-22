/** The M1 journey: scan the table code, order, cook, serve, take cash, table closed. */
import { execSync } from "node:child_process";
import { expect, test, type APIRequestContext } from "@playwright/test";

const API = `${process.env.E2E_API_URL ?? "http://127.0.0.1:8010"}/api/v1`;
const STAFF = "http://localhost:5274";
const PLATFORM = "http://localhost:5275";

/**
 * DineFlow staff accounts only exist through the command line, so the test runs it where the API runs:
 * in the api-e2e container on a developer PC, or directly in CI (E2E_ADMIN_CMD and E2E_ADMIN_CWD).
 */
function makePlatformAdmin(email: string): string {
  const command = process.env.E2E_ADMIN_CMD ?? "docker compose -f ../docker/compose.yml exec -T api-e2e php artisan dineflow:make-admin";
  const out = execSync(`${command} ${email}`, { cwd: process.env.E2E_ADMIN_CWD ?? ".", encoding: "utf8" });
  return /password: (\S+)/.exec(out)?.[1] ?? "";
}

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
  return { email, password, qrUrl: qr.qr_url as string, name: `E2E ${stamp}` };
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
    // The AI waiter says hello once; minimising it leaves its icon on the screen.
    const welcome = diner.getByRole("dialog", { name: "Chef AI" });
    await expect(welcome.getByText(/I can help you explore the menu/)).toBeVisible();
    await welcome.getByRole("button", { name: "Minimize assistant" }).click();
    await expect(diner.getByRole("button", { name: /^Open Chef AI/ })).toBeVisible();
    await diner.reload();
    await expect(diner.getByRole("button", { name: "Add Test Biryani" }).first()).toBeVisible();
    await expect(welcome).toBeHidden();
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

  const card = (number: string) => staff.getByRole("article", { name: `Order ${number}` });
  const column = (name: string) => staff.getByRole("region", { name, exact: true });
  const drag = async (number: string, to: string) => {
    const from = (await card(number).boundingBox())!;
    const drop = (await column(to).boundingBox())!;
    await staff.mouse.move(from.x + from.width / 2, from.y + 40);
    await staff.mouse.down();
    await staff.mouse.move(drop.x + drop.width / 2, drop.y + 80, { steps: 8 });
    await staff.mouse.up();
  };

  await test.step("staff move it across the board", async () => {
    await staff.goto(STAFF);
    await staff.getByLabel("Email").fill(shop.email);
    await staff.getByLabel("Password").fill(shop.password);
    await staff.getByRole("button", { name: "Clock in" }).click();
    await staff.getByRole("link", { name: /Order tracking/ }).first().click();
    await drag("#1001", "Accepted"); // drag and drop saves the new status
    await expect(column("Accepted").getByRole("article")).toHaveCount(1);
    await drag("#1001", "Served"); // skipping steps is refused
    await expect(column("Accepted").getByRole("article")).toHaveCount(1);

    await card("#1001").getByRole("button", { name: "Details" }).click();
    const details = staff.getByRole("dialog", { name: "Order #1001" });
    await expect(details.getByText("E2E Guest")).toBeVisible();
    await expect(details.getByText("Test Biryani").first()).toBeVisible();
    await details.getByRole("button", { name: "Close" }).click();

    await card("#1001").getByRole("button", { name: "Start preparing" }).click();
    await card("#1001").getByRole("button", { name: "Mark ready" }).click();
    await expect(column("Ready").getByRole("article")).toHaveCount(1);
    await card("#1001").getByRole("button", { name: "Mark served" }).click();
    await expect(column("Served").getByRole("article")).toHaveCount(1);
    await expect(diner.getByText("Enjoy your meal!")).toBeVisible();
  });

  await test.step("diner orders more without a new code", async () => {
    await diner.getByRole("button", { name: "Order more" }).click();
    await diner.getByRole("button", { name: "Add Test Biryani" }).first().click();
    await diner.getByRole("button", { name: /View (basket|shared cart)/ }).click();
    await diner.getByRole("button", { name: "Continue to billing" }).click();
    await diner.getByLabel("Full name").fill("E2E Guest");
    await diner.getByRole("button", { name: "Confirm order", exact: true }).click();
    await expect(diner.getByText("Waiting for the restaurant to accept it.")).toBeVisible();
  });

  await test.step("the counter cannot settle before it is served", async () => {
    await staff.getByRole("link", { name: /Cashier/ }).first().click();
    await expect(staff.getByRole("button", { name: /Settle cash/ })).toBeDisabled();
    await staff.getByRole("link", { name: /Order tracking/ }).first().click();
    for (const action of ["Accept order", "Start preparing", "Mark ready", "Mark served"]) {
      await card("#1002").getByRole("button", { name: action }).click();
    }
  });

  await test.step("diner pays with cash and leaves a review", async () => {
    await diner.getByRole("button", { name: "Pay with cash" }).click();
    await expect(diner.getByRole("heading", { name: "Your order has been received!" })).toBeVisible();
    await expect(diner.getByText("Amount to pay")).toBeVisible();
    await diner.getByRole("button", { name: "Back to my order" }).click();
    for (const number of ["#1001", "#1002"]) await expect(diner.getByRole("listitem").filter({ hasText: number }).first()).toBeVisible(); // the guest's history
    await diner.getByRole("button", { name: "Pay with cash" }).click();
    // Tracking has a rating button too: wait for the cash screen, or a late reply moves the page.
    await expect(diner.getByRole("heading", { name: "Your order has been received!" })).toBeVisible();
    await diner.getByRole("button", { name: "Rate your meal" }).click();
    await diner.getByRole("radio", { name: "5 of 5 stars" }).click();
    await diner.getByLabel("Tell us about it (optional)").fill("Lovely food");
    await diner.getByRole("button", { name: "Submit review" }).click();
    await expect(diner.getByRole("heading", { name: "Thank you for dining with us!" })).toBeVisible();
    await diner.getByRole("button", { name: "Back to my order" }).click();
  });

  await test.step("staff see the table's order history", async () => {
    await staff.getByRole("link", { name: "Order history" }).first().click();
    await expect(staff.getByRole("button", { name: "Order #1001" })).toBeVisible();
    await staff.getByRole("button", { name: "Order #1002" }).click();
    await expect(staff.getByRole("dialog", { name: "Order #1002" }).getByText("E2E Guest")).toBeVisible();
    await staff.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  });

  await test.step("the owner reads the review", async () => {
    await staff.getByRole("link", { name: "Reviews" }).first().click();
    const review = staff.getByRole("article", { name: "Order #1002" });
    await expect(review.getByText("E2E Guest")).toBeVisible();
    await expect(review.getByText("Lovely food")).toBeVisible();
    await expect(review.getByText("Test Biryani")).toBeVisible();
    await expect(review.getByRole("img", { name: "5 of 5 stars" })).toBeVisible();
  });

  await test.step("cashier takes cash and the table closes", async () => {
    await staff.getByRole("link", { name: /Cashier/ }).first().click();
    staff.once("dialog", (dialog) => void dialog.accept()); // "Record the cash and close the table?"
    await staff.getByRole("button", { name: /Settle cash/ }).click();
    await expect(staff.getByText("No open tables. Everything is settled.")).toBeVisible();
    await expect(diner.getByRole("button", { name: "Save or print receipt" })).toBeVisible();
  });
});

test("the owner sets VAT and picks which charges it covers", async ({ page, request }) => {
  const shop = await newRestaurant(request);
  await page.goto(STAFF);
  await page.getByLabel("Email").fill(shop.email);
  await page.getByLabel("Password").fill(shop.password);
  await page.getByRole("button", { name: "Clock in" }).click();
  await page.getByRole("link", { name: "Settings" }).first().click();
  const example = page.getByRole("region", { name: "Example bill" });
  await page.getByLabel("VAT (%)").fill("10");
  for (const [name, rate] of [["Service charge", "10"], ["Duty", "20"]] as const) {
    await page.getByRole("button", { name: "+ Add charge" }).click();
    await page.getByLabel("Name on the bill").last().fill(name);
    await page.getByLabel("Rate (%)").last().fill(rate);
  }
  await expect(example).toContainText("1,430"); // VAT on food, service and duty
  await page.getByRole("switch", { name: "VAT applies to Duty" }).click();
  await expect(example).toContainText("1,410"); // duty no longer carries VAT
  await page.getByRole("button", { name: /^Save/ }).first().click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("switch", { name: "VAT applies to Duty" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("region", { name: "Example bill" })).toContainText("1,410");
});

test("a coupon made in the admin lowers the guest's bill, once", async ({ browser, request }) => {
  const shop = await newRestaurant(request);
  const staff = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const diner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await staff.goto(STAFF);
  await staff.getByLabel("Email").fill(shop.email);
  await staff.getByLabel("Password").fill(shop.password);
  await staff.getByRole("button", { name: "Clock in" }).click();
  await staff.getByRole("link", { name: "Coupons" }).first().click();
  await staff.getByLabel("Code (leave empty to make one)").fill("WELCOME10");
  await staff.getByRole("button", { name: "Create coupon" }).click();
  await expect(staff.getByRole("listitem", { name: "WELCOME10" })).toContainText("active");
  await staff.getByRole("switch", { name: "Send follow-up emails" }).click();
  await staff.getByRole("button", { name: "Save follow-up" }).click();
  await expect(staff.getByText("Follow-up saved")).toBeVisible();

  await diner.goto(shop.qrUrl);
  await diner.getByRole("button", { name: /Start ordering/ }).click();
  await diner.getByRole("dialog", { name: "Chef AI" }).getByRole("button", { name: "Minimize assistant" }).click(); // the welcome
  await diner.getByRole("button", { name: "Add Test Biryani" }).first().click();
  await diner.getByRole("button", { name: /View (basket|shared cart)/ }).click();
  await diner.getByRole("button", { name: "Continue to billing" }).click();
  await diner.getByLabel("Full name").fill("Coupon Guest");
  await diner.getByLabel("Mobile number").fill(`018${String(Date.now()).slice(-8)}`);
  await diner.getByLabel("Email (optional)").fill("guest@example.test");
  await diner.getByRole("checkbox", { name: /Email me offers/ }).check();
  await diner.getByLabel("Coupon code").fill("NOPE1234");
  await diner.getByRole("button", { name: "Apply" }).click();
  await expect(diner.getByText(/not valid or has already been used/)).toBeVisible();
  await diner.getByLabel("Coupon code").fill("welcome10");
  await diner.getByRole("button", { name: "Apply" }).click();
  await expect(diner.getByText("Coupon WELCOME10 applied")).toBeVisible();
  await expect(diner.getByText("−৳25")).toBeVisible();
  await diner.getByRole("button", { name: "Send verification code" }).click();
  const code = /Your code is (\d{6})/.exec((await diner.getByText(/Your code is \d{6}/).textContent()) ?? "")?.[1] ?? "";
  await diner.getByLabel("6-digit code").fill(code);
  await diner.getByRole("button", { name: "Verify and confirm order" }).click();
  await expect(diner.getByText("Waiting for the restaurant to accept it.")).toBeVisible();
  await expect(diner.getByText("−৳25").first()).toBeVisible();

  await staff.reload();
  await expect(staff.getByRole("listitem", { name: "WELCOME10" })).toContainText("used");
  await expect(staff.getByText(/1 so far/)).toBeVisible();
});

test("an offer made in the admin lowers the price the guest sees", async ({ browser, request }) => {
  const shop = await newRestaurant(request);
  const staff = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const diner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await staff.goto(STAFF);
  await staff.getByLabel("Email").fill(shop.email);
  await staff.getByLabel("Password").fill(shop.password);
  await staff.getByRole("button", { name: "Clock in" }).click();
  await staff.getByRole("link", { name: "Offers" }).first().click();
  // Start yesterday, so the browser's and the restaurant's clocks cannot disagree about "now".
  const day = (offset: number) => `${new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10)}T12:00`;
  await staff.getByLabel("Discount (%)").fill("20");
  await staff.getByLabel("Starts").fill(day(-1));
  await staff.getByLabel("Ends").fill(day(1));
  await staff.getByRole("button", { name: "Save offer" }).click();
  await expect(staff.getByRole("listitem", { name: "Test Biryani" })).toContainText("Running");

  await diner.goto(shop.qrUrl);
  await diner.getByRole("button", { name: /Start ordering/ }).click();
  await diner.getByRole("dialog", { name: "Chef AI" }).getByRole("button", { name: "Minimize assistant" }).click();
  await expect(diner.getByText("20% off").first()).toBeVisible();
  await diner.getByRole("button", { name: "Add Test Biryani" }).first().click();
  await expect(diner.getByRole("button", { name: /View (basket|shared cart)/ })).toContainText("200");
});

test("a platform admin finds a restaurant, suspends it and brings it back", async ({ browser, request }) => {
  const shop = await newRestaurant(request);
  const adminEmail = `admin-${Date.now()}@example.test`;
  const adminPassword = makePlatformAdmin(adminEmail);
  expect(adminPassword).not.toBe("");
  const platform = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const staff = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const diner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const signIn = async (page: typeof staff, url: string, email: string, password: string, button: string) => {
    await page.goto(url);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: button }).click();
  };

  await test.step("a restaurant owner cannot use the platform sign-in", async () => {
    await signIn(platform, PLATFORM, shop.email, shop.password, "Sign in");
    await expect(platform.getByRole("alert")).toHaveText("Invalid credentials.");
  });

  await test.step("the platform admin finds the restaurant and its figures", async () => {
    await platform.getByLabel("Email").fill(adminEmail);
    await platform.getByLabel("Password").fill(adminPassword);
    await platform.getByRole("button", { name: "Sign in" }).click();
    // The first sign-in after a cold start can take longer than the default 15 s on CI.
    await expect(platform.getByRole("heading", { name: "Platform overview" })).toBeVisible({ timeout: 45_000 });
    await expect(platform.getByText("Subscriptions and plans")).toBeVisible({ timeout: 45_000 }); // marked as not set up, not a made-up number
    await platform.getByRole("link", { name: "Restaurants" }).first().click();
    await platform.getByLabel("Search by name").fill(shop.name);
    await platform.getByRole("link", { name: shop.name }).click();
    await expect(platform.getByRole("heading", { name: shop.name })).toBeVisible();
    await expect(platform.getByText("This restaurant has not received an order yet.")).toBeVisible();
  });

  await test.step("suspending it signs out staff and closes the table codes", async () => {
    await platform.getByRole("button", { name: "Suspend", exact: true }).click();
    await platform.getByLabel("Reason (only DineFlow sees this)").fill("Unpaid invoice");
    await platform.getByRole("button", { name: "Suspend restaurant" }).click();
    await expect(platform.getByText("This restaurant is suspended")).toBeVisible();
    await signIn(staff, STAFF, shop.email, shop.password, "Clock in");
    await expect(staff.getByText(/suspended by DineFlow/)).toBeVisible();
    await diner.goto(shop.qrUrl);
    await expect(diner.getByRole("heading", { name: /This QR code isn.t active/ })).toBeVisible();
  });

  await test.step("activating it opens everything again", async () => {
    await platform.getByRole("button", { name: "Activate" }).click();
    await expect(platform.getByText("Restaurant activated")).toBeVisible();
    await signIn(staff, STAFF, shop.email, shop.password, "Clock in");
    await expect(staff.getByRole("link", { name: "Table floor" }).first()).toBeVisible();
    await platform.getByRole("link", { name: "Activity log" }).first().click();
    // The e2e database keeps earlier runs, so match this run's restaurant name.
    await expect(platform.getByText(`Suspended the restaurant · ${shop.name}`)).toBeVisible();
  });
});
