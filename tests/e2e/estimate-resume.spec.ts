import { expect, test } from "playwright/test";
import { TEST_ADDRESS } from "../fixtures/test-data";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";

test.beforeEach(async ({ page }) => { await installSafeApiMocks(page); });

test("save is optional; explicitly update, resume with address hidden, then forget", async ({ page }) => {
  await new HomeEstimatePage(page).openReadyEstimate();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("solarProgress") ?? "null"));
  const bill = page.locator("#estimate-monthly-bill");
  expect(await read()).toBeNull();
  await button("Save for later").click();
  await expect(page.getByRole("status").filter({ hasText: "Saved. Return" })).toBeVisible();
  const first = await read();
  await bill.selectOption("250");
  await expect(bill).toHaveValue("250");
  expect(await read()).toEqual(first);
  await button("Update saved estimate").click();
  expect((await read()).monthlyBill).toBe(250);
  await page.goto("/");
  await expect(button("Continue my estimate")).toBeVisible();
  await expect(page.getByText(/1234 Test Solar Way/)).toHaveCount(0);
  await button("Show saved address").click();
  await expect(page.getByText(/1234 Test Solar Way/)).toBeVisible();
  await button("Hide address").click();
  await expect(page.getByText(/1234 Test Solar Way/)).toHaveCount(0);
  await button("Continue my estimate").click();
  await expect(bill).toHaveValue("250");
  expect(new URL(page.url()).searchParams.get("address")).toBe(TEST_ADDRESS);
  await button("Forget saved estimate").click();
  await expect(page.getByText("Saved estimate removed from this browser.")).toBeVisible();
  expect(await read()).toBeNull();
  await page.goto("/");
  await expect(button("Continue my estimate")).toHaveCount(0);
});

test("another roof is not overwritten on view; replace is explicit and syncs between tabs", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("solarProgress", JSON.stringify({
    address: "89 Other Test Road", monthlyBill: 190, savedAt: new Date().toISOString(),
  })));
  await page.reload();
  await page.getByRole("button", { name: "Show saved address" }).click();
  await expect(page.getByText("89 Other Test Road")).toBeVisible();
  const other = await context.newPage();
  await installSafeApiMocks(other);
  await new HomeEstimatePage(other).openReadyEstimate();
  await expect(other.getByText(/will replace the other saved property/)).toBeVisible();
  await expect(other.getByText("89 Other Test Road")).toHaveCount(0);
  await other.getByRole("button", { name: "Replace saved estimate" }).click();
  await expect(page.getByText("89 Other Test Road")).toHaveCount(0);
  await page.getByRole("button", { name: "Show saved address" }).click();
  await expect(page.getByText(/1234 Test Solar Way/)).toBeVisible();
  await page.getByRole("button", { name: "Forget saved estimate" }).click();
  await expect(other.getByRole("button", { name: "Save for later" })).toBeVisible();
});

test("blocked save storage cannot break the calculator or falsely claim success", async ({ page }) => {
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function(key: string) {
      if (key === "solarProgress") throw new Error("Test: no storage");
      return read.call(this, key);
    };
  });
  await new HomeEstimatePage(page).openReadyEstimate();
  await page.getByRole("button", { name: "Save for later" }).click();
  await expect(page.getByText(/could not access the saved estimate/)).toBeVisible();
  await page.getByRole("tab", { name: "Savings", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Savings", exact: true })).toHaveAttribute("aria-selected", "true");
});
