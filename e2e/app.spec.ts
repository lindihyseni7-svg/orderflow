import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => { page.on("pageerror", (error) => { throw error; }); await page.addInitScript((key) => localStorage.setItem(key, "seen"), "orderflow-guide"); });
async function demo(page: Page) { await page.goto("/"); await page.getByRole("button", { name: "Open the demo" }).first().click(); await expect(page.getByRole("heading", { name: /orders to send/ })).toBeVisible({ timeout: 20_000 }); }
type Row = { id: string; sku: string; name: string; number: number; onHand: number; reserved: number; status: string };
const read = async <T>(page: Page, path: string) => (await (await page.request.get(`/api/${path}`)).json()) as T;
const product = async (page: Page, sku: string) => (await read<{ rows: Row[] }>(page, `products?q=${sku}`)).rows.find((row) => row.sku === sku)!;
const sound = async (page: Page, name: string) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect.soft(violations.map(({ id, nodes }) => `${name}: ${id} ${nodes[0]?.html}`)).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} is wider than the screen`).toBeLessThanOrEqual(0);
};

test("fifty buyers, one piece, one winner", async ({ page }) => {
  await page.goto("/"); await page.getByRole("button", { name: "Let them buy" }).click();
  await expect(page.getByText(/^Buyer \d+ has it\.$/)).toBeVisible({ timeout: 20_000 }); await expect(page.getByText("The other 49 orders are saved and wait.")).toBeVisible();
  await expect(page.getByText(/ got it$/)).toHaveCount(1); await expect(page.getByText(/ has to wait$/)).toHaveCount(49);
});

test("a new shop: from the first product to the returned parcel", async ({ page }) => {
  const mark = Date.now().toString(36); await page.goto("/register");
  await page.getByLabel("Your name").fill("Test Person"); await page.getByLabel("Shop").fill("Test Shop"); await page.getByLabel("E-mail").fill(`e2e-${mark}@example.com`); await page.getByLabel("Password").fill("short"); await page.getByRole("button", { name: "Create it" }).click();
  await expect(page.getByLabel("Password")).toHaveAttribute("aria-invalid", "true"); await page.getByLabel("Password").fill("a long password"); await page.getByRole("button", { name: "Create it" }).click(); await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/products"); await page.getByRole("button", { name: "New product" }).click(); let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save" }).click(); await expect(dialog.getByLabel("Name")).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel("Name").fill("Test lamp"); await dialog.getByLabel("SKU").fill("T-1"); await dialog.getByLabel("Sale price").fill("12,50"); await dialog.getByLabel("Purchase price").fill("5"); await dialog.getByLabel("Pieces on the shelf now").fill("10"); await dialog.getByLabel("Minimum").fill("3"); await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Why 10?" })).toBeVisible();
  await page.goto("/app/orders/new"); await page.getByRole("button", { name: "Somebody new" }).click(); await page.getByLabel("Name", { exact: true }).fill("Ana Test"); await page.getByLabel("E-mail").fill("ana@example.com"); await page.getByLabel("City").fill("Prishtina");
  await page.getByRole("combobox", { name: "Add a product" }).fill("lamp"); await page.getByRole("option", { name: /Test lamp/ }).click(); await page.getByLabel("Pieces of Test lamp").fill("2"); await expect(page.getByText("Everything is there.")).toBeVisible(); await page.getByRole("button", { name: "Save the order" }).click();
  await expect(page.getByText("is confirmed and its goods are reserved")).toBeVisible(); await expect(page.getByRole("heading", { name: "Letters to the customer" })).toBeVisible();
  expect(await product(page, "T-1")).toMatchObject({ onHand: 10, reserved: 2 }); const url = page.url();
  await page.getByRole("link", { name: "Pack with the scanner" }).click(); const code = page.getByLabel("Barcode, SKU or order number"), close = page.getByRole("button", { name: /missing|Close the parcel/ });
  await code.fill("WRONG"); await code.press("Enter"); await expect(page.getByText("WRONG is not in this order")).toBeVisible(); await expect(close).toBeDisabled();
  for (let index = 0; index < 2; index++) { await code.fill("t-1"); await code.press("Enter"); } await expect(page.getByText("Test lamp, 2 of 2")).toBeVisible(); await code.fill("T-1"); await code.press("Enter"); await expect(page.getByText("one too many")).toBeVisible();
  await close.click(); await expect(page.getByText(/is packed\./)).toBeVisible();
  await page.goto(url); await page.getByRole("button", { name: "Ship it" }).click(); dialog = page.getByRole("dialog"); await dialog.getByLabel("Tracking number").fill("TRACK-1"); await dialog.getByRole("button", { name: "Ship it" }).click(); await expect(page.getByText("shipped it")).toBeVisible();
  expect(await product(page, "T-1")).toMatchObject({ onHand: 8, reserved: 0 });
  await page.getByRole("button", { name: "It came back" }).click(); dialog = page.getByRole("dialog"); await dialog.getByLabel("Test lamp").fill("1"); await dialog.getByLabel("Why?").fill("Arrived damaged"); await dialog.getByRole("button", { name: "Save" }).click(); await expect(dialog).toBeHidden(); await expect(page.getByText("· 1 came back")).toBeVisible();
  expect(await product(page, "T-1")).toMatchObject({ onHand: 9, reserved: 0 });
  await page.getByRole("link", { name: "Test lamp" }).click(); await expect(page.getByRole("heading", { name: "Why 9?" })).toBeVisible();
  await page.getByRole("button", { name: "Count", exact: true }).click(); await page.getByLabel("Counted pieces").fill("7"); await page.getByLabel("Why is it different?").fill("Broken"); await page.getByRole("dialog").getByRole("button", { name: "Save" }).click(); await expect(page.getByRole("heading", { name: "Why 7?" })).toBeVisible();
  await page.goto("/app/reports"); await expect(page.getByText("Arrived damaged")).toBeVisible(); await expect(page.getByText("were added up again")).toBeVisible();
});

test("an order that can’t be confirmed gets its goods from the delivery", async ({ page }) => {
  await demo(page); const mug = await product(page, "MUG-01"); expect(mug.onHand - mug.reserved).toBe(0);
  await page.goto("/app/orders/new"); await page.getByRole("combobox", { name: "Customer" }).fill("Hana"); await page.getByRole("option").first().click(); await page.getByRole("combobox", { name: "Add a product" }).fill("MUG-01"); await page.getByRole("option", { name: /Mug, sand/ }).click();
  await expect(page.getByText("Only 0 free")).toBeVisible(); await page.getByRole("button", { name: "Save the order" }).click(); await expect(page.getByText("It can’t be confirmed yet")).toBeVisible(); await expect(page.getByRole("button", { name: "Confirm and reserve" })).toBeDisabled(); const url = page.url();
  await page.goto("/app/buying"); await page.getByRole("button", { name: "Order something" }).click(); const dialog = page.getByRole("dialog"); await dialog.getByLabel("Supplier").selectOption({ label: "Sample Ceramics GmbH" }); await dialog.getByRole("combobox", { name: "Add a product" }).fill("MUG-01"); await dialog.getByRole("option", { name: /Mug, sand/ }).click(); await dialog.getByLabel("Pieces of Mug, sand").fill("200"); await dialog.getByRole("button", { name: "Order", exact: true }).click(); await expect(page.getByText(/is written down/)).toBeVisible();
  const [delivery] = await read<{ id: string }[]>(page, "purchases?open=yes"); await page.goto(`/app/scan?mode=receive&purchase=${delivery!.id}`); await page.getByRole("button", { name: "All arrived" }).click(); await page.getByRole("button", { name: /^Put 200 pieces/ }).click(); await expect(page.getByText(/200 pieces received.*waiting orders? got the goods/)).toBeVisible();
  await page.goto(url); await expect(page.getByText("It can’t be confirmed yet")).toBeHidden(); await expect(page.getByText("confirmed it").first()).toBeVisible();
});

test("the board, the list and many orders at once", async ({ page }) => {
  await demo(page); await page.goto("/app/orders"); const column = (name: string) => page.getByRole("region", { name, exact: true }), card = column("Confirmed").getByRole("listitem").first(); await expect(card).toBeVisible();
  const number = await card.getByRole("link").innerText(); await card.dragTo(column("Processing")); await expect(page.getByText(`Order ${number}: processing.`)).toBeVisible(); await expect(column("Processing").getByRole("link", { name: number })).toBeVisible();
  await page.getByRole("button", { name: "List" }).click(); await page.getByRole("group", { name: "Status" }).getByRole("button", { name: /^Ready/ }).click(); await expect(page).toHaveURL(/status=READY/); const boxes = page.getByRole("checkbox", { name: /^Choose order/ }); await expect(boxes).toHaveCount((await read<{ count: number }>(page, "orders?status=READY")).count);
  await boxes.nth(0).check(); await boxes.nth(1).check(); await page.getByRole("button", { name: "Ship it" }).click(); await expect(page.getByText("2 orders: shipped.")).toBeVisible();
  const download = page.waitForEvent("download"); await page.getByLabel("Export this list").selectOption("xlsx"); expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
  await page.getByRole("searchbox", { name: "Search" }).fill("nobody at all"); await page.keyboard.press("Enter"); await expect(page.getByText("Nothing fits to this filter")).toBeVisible(); await page.getByRole("button", { name: "Show everything" }).click(); await expect(boxes.first()).toBeVisible();
});

test("a list with mistakes is stopped, a good one is saved", async ({ page }) => {
  await demo(page); await page.goto("/app/import"); await page.getByRole("button", { name: "A list with mistakes" }).click(); await expect(page.getByText(/^\d problems$/)).toBeVisible(); await expect(page.getByRole("button", { name: "Save it" })).toBeHidden();
  await page.getByRole("button", { name: "Another file" }).click(); await page.getByLabel("File to import").setInputFiles({ name: "mine.csv", mimeType: "text/csv", buffer: Buffer.from("Code;Title;Pieces;Price\nNEW-1;My own thing;12;9,90\n") });
  const sku = page.getByLabel("Meaning of the column Code"); await expect(sku).toBeVisible(); if ((await sku.inputValue()) !== "sku") await sku.selectOption("sku"); for (const [column, value] of [["Title", "name"], ["Pieces", "quantity"], ["Price", "salePrice"]] as const) { const select = page.getByLabel(`Meaning of the column ${column}`); await expect(select).toBeEnabled(); if ((await select.inputValue()) !== value) await select.selectOption(value); }
  await expect(page.getByText("This would happen")).toBeVisible(); expect(await product(page, "NEW-1")).toBeUndefined(); await page.getByRole("button", { name: "Save it" }).click(); await expect(page.getByText("Saved", { exact: true })).toBeVisible(); expect(await product(page, "NEW-1")).toMatchObject({ onHand: 12 });
});

test("every page is accessible and fits on a phone", async ({ page }) => {
  test.setTimeout(100_000); await demo(page); const lamp = await product(page, "LAMP-01"), order = (await read<{ rows: Row[] }>(page, "orders?status=CONFIRMED")).rows[0]!;
  const paths = ["", "/orders", "/orders?view=list", "/orders/new", `/orders/${order.id}`, "/products", `/products/${lamp.id}`, "/buying", "/buying?tab=deliveries", "/buying?tab=suppliers", "/customers", "/reports", "/activity", "/import", "/scan", `/scan?order=${order.id}`, "/settings"];
  for (const width of [1360, 390]) { await page.setViewportSize({ width, height: 844 }); for (const path of paths) { await page.goto(`/app${path}`); await expect(page.locator("[aria-busy=true]")).toHaveCount(0); await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); await sound(page, `${path || "overview"} ${width}`); } }
  await page.getByRole("button", { name: "More" }).click(); await expect(page.getByRole("link", { name: "Reports" })).toBeVisible();
});
test("the public pages are accessible, and the app is closed", async ({ page }) => {
  for (const path of ["/", "/login", "/register", "/forgot", "/nothing-here"]) { await page.goto(path); await sound(page, path); }
  await page.goto("/app/orders"); await expect(page).toHaveURL(/\/login/); expect((await page.request.get("/api/orders")).status()).toBe(401); expect((await page.request.post("/api/orders", { data: {} })).status()).toBe(401);
});

test("search with the keyboard, and the guide", async ({ page }) => {
  await demo(page); const { rows } = await read<{ rows: Row[] }>(page, "products"); await page.keyboard.press("Control+k"); const search = page.getByRole("combobox", { name: "Search everything" }); await search.fill(rows[0]!.sku);
  await expect(page.getByRole("option", { name: rows[0]!.name }).first()).toBeVisible(); const { violations } = await new AxeBuilder({ page }).analyze(); expect(violations.map(({ id, nodes }) => `${id} ${nodes[0]?.html}`)).toEqual([]); await page.getByRole("option", { name: rows[0]!.name }).first().click(); await expect(page).toHaveURL(/products\/[0-9a-f-]{36}/);
  await page.keyboard.press("Control+k"); await search.fill("show me"); await page.keyboard.press("Enter"); const guide = page.getByRole("complementary", { name: "Guide" }); for (let step = 0; step < 4; step++) await guide.getByRole("button", { name: "Next" }).click(); await guide.getByRole("button", { name: "Done" }).click(); await expect(guide).toBeHidden();
});
