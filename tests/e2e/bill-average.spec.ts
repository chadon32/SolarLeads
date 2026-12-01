import { expect, test, type Page } from "playwright/test";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";
import { TEST_ADDRESS } from "../fixtures/test-data";

test.beforeEach(async ({ page }) => { await installSafeApiMocks(page); });

async function openCalculator(page: Page) {
  await page.getByRole("button", { name: "Calculate my monthly average" }).click();
  return page.getByRole("region", { name: "Bill history calculator" });
}

test("slow scripts cannot discard an early bill or address entry", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, async route => {
    await gate;
    await route.continue();
  });
  const home = new HomeEstimatePage(page);
  try {
    await page.goto("/", { waitUntil: "commit" });
    await expect(home.addressInput()).toBeDisabled();
    await expect(page.getByRole("button", { name: "Calculate my monthly average" })).toBeDisabled();
    release();
    await home.monthlyBillInput().fill("251");
    await home.selectTestAddress();
    await expect(page.locator("#estimate-monthly-bill")).toHaveValue("251");
  } finally { release(); }
});

test("an annual total changes the starting bill only on Apply", async ({ page }) => {
  await new HomeEstimatePage(page).open();
  const bill = page.locator("#monthly-bill-input");
  const before = await bill.inputValue();
  const editor = await openCalculator(page);
  const input = editor.getByLabel("12-month electricity total ($)", { exact: true });
  await input.fill("$3,036.55");
  await expect(editor.getByRole("status")).toContainText("$253 per month");
  await expect(bill).toHaveValue(before);
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(bill).toHaveValue(before);
  await openCalculator(page);
  await expect(input).toHaveValue("");
  await input.fill("$3,036.55");
  await editor.getByRole("button", { name: "Use this average" }).click();
  await expect(bill).toHaveValue("253");
  await expect(page.getByRole("button", { name: "Calculate my monthly average" })).toBeFocused();
  await new HomeEstimatePage(page).selectTestAddress();
  await expect(page.locator("#estimate-monthly-bill")).toHaveValue("253");
});

test("partial-year charges update the Savings estimate but individual amounts are not shared", async ({ page }, testInfo) => {
  const sent: string[] = [];
  page.on("request", req => sent.push(req.url() + (req.postData() ?? "")));
  await new HomeEstimatePage(page).openReadyEstimate();
  await page.getByRole("tab", { name: "Savings", exact: true }).click();
  const editor = await openCalculator(page);
  const apply = editor.getByRole("button", { name: "Use this average" });
  await editor.getByLabel("Individual bills").check();
  await editor.getByLabel("January ($)", { exact: true }).fill("321.91");
  await expect(apply).toBeDisabled();
  const feb = editor.getByLabel("February ($)", { exact: true });
  await feb.fill("-5");
  await expect(feb).toHaveAttribute("aria-invalid", "true");
  await expect(apply).toBeDisabled();
  await feb.fill("0");
  await expect(editor.getByRole("status")).toContainText("$161 per month, rounded from 2 months. Partial year");
  expect(await editor.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await testInfo.attach("bill-history-calculator", { body: await editor.screenshot(), contentType: "image/png" });
  await apply.click();
  await expect(page.locator("#estimate-monthly-bill")).toHaveValue("161");
  await expect(page.getByText(/Based on a \$161 average bill/)).toBeVisible();
  await page.getByRole("tab", { name: "Send Report", exact: true }).click();
  await expect(page.getByLabel("Average monthly electric bill")).toHaveValue(/^\$100.\$199$/);
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(stored).not.toContain("321.91");
  expect(page.url()).not.toContain("321.91");
  expect(sent.some(payload => payload.includes("321.91"))).toBe(false);
});

test("an embedded iOS estimate applies the average to its own bill picker", async ({ page }) => {
  await page.goto(`/estimate?app=ios&address=${encodeURIComponent(TEST_ADDRESS)}`);
  await page.getByRole("tab", { name: "Savings", exact: true }).click();
  const editor = await openCalculator(page);
  await editor.getByLabel("12-month electricity total ($)", { exact: true }).fill("3648");
  await editor.getByRole("button", { name: "Use this average" }).click();
  await expect(page.locator("#savings-monthly-bill")).toHaveValue("304");
});

test("a local bill file can be reviewed, corrected, and applied without transmitting the individual charges", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", req => sent.push(req.url() + (req.postData() ?? "")));
  await new HomeEstimatePage(page).open();
  const bill = page.locator("#monthly-bill-input");
  const before = await bill.inputValue();
  const editor = await openCalculator(page);
  await editor.getByLabel("Individual bills").check();
  await editor.getByLabel("March ($)", { exact: true }).fill("190");
  await editor.getByLabel("January ($)", { exact: true }).fill("240");
  await editor.getByLabel("Import billing history").check();
  const source = editor.getByRole("textbox", { name: "Paste or edit monthly charges" });
  const review = editor.getByRole("button", { name: "Review monthly amounts" });
  const file = editor.getByLabel("Choose a local CSV or text file");
  await source.fill("Jan,125\nJanuary,130");
  await expect(editor.getByRole("status")).toContainText("Row 2: January appears twice");
  await expect(review).toBeDisabled();
  await editor.getByRole("button", { name: "Cancel import" }).click();
  await expect(editor.getByLabel("January ($)", { exact: true })).toHaveValue("240");
  await editor.getByLabel("Import billing history").check();
  await expect(source).toHaveValue("");
  await file.setInputFiles({ name: "private-qa.csv", mimeType: "text/csv", buffer: Buffer.from('Month,Amount\nJAN,"$260.73"\nFeb,0\nMarch,\n') });
  await expect(editor.getByRole("status")).toContainText("2 charges ready. Months already entered that will be replaced: 1.");
  await expect(bill).toHaveValue(before);
  await review.click();
  await expect(editor.getByLabel("Individual bills")).toBeFocused();
  await expect(editor.getByLabel("January ($)", { exact: true })).toHaveValue("260.73");
  await expect(editor.getByLabel("February ($)", { exact: true })).toHaveValue("0.00");
  await expect(editor.getByLabel("March ($)", { exact: true })).toHaveValue("190");
  await editor.getByLabel("March ($)", { exact: true }).fill("200");
  await expect(editor.getByRole("status")).toContainText("$154 per month, rounded from 3 months. Partial year");
  await expect(bill).toHaveValue(before);
  await editor.getByRole("button", { name: "Use this average" }).click();
  await expect(bill).toHaveValue("154");
  await openCalculator(page);
  await editor.getByLabel("Import billing history").check();
  await expect(source).toHaveValue("");
  expect(await editor.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(sent.some(s => s.includes("260.73") || s.includes("private-qa.csv"))).toBe(false);
  expect(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage]))).not.toContain("260.73");
});

test("paste works on Savings and a rejected file cannot reuse an earlier valid import", async ({ page }) => {
  await new HomeEstimatePage(page).openReadyEstimate();
  await page.getByRole("tab", { name: "Savings", exact: true }).click();
  const editor = await openCalculator(page);
  await editor.getByLabel("Import billing history").check();
  const source = editor.getByRole("textbox", { name: "Paste or edit monthly charges" });
  const review = editor.getByRole("button", { name: "Review monthly amounts" });
  const template = editor.getByRole("link", { name: "Download blank CSV template" });
  await expect(template).toHaveAttribute("download", "SolarTelligence-monthly-bills.csv");
  await source.fill("jan\t123.50\nFeb\t105.50");
  await expect(review).toBeEnabled();
  await editor.getByLabel("Choose a local CSV or text file").setInputFiles({
    name: "not-a-table.pdf", mimeType: "application/pdf", buffer: Buffer.from("synthetic"),
  });
  await expect(review).toBeDisabled();
  await expect(source).toHaveValue("");
  await expect(editor.getByRole("status")).toContainText("Do not select a full bill or a PDF.");
  await source.fill("jan\t123.50\nFeb\t105.50");
  await review.click();
  await editor.getByRole("button", { name: "Use this average" }).click();
  await expect(page.locator("#estimate-monthly-bill")).toHaveValue("115");
});
