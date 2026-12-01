import { expect, test } from "playwright/test";

test("operators can locate a report by its printed ID without bypassing pipeline filters", async ({ page }) => {
  await page.goto("/dashboard");
  await page.locator('input[type="password"]').fill("dashboard-workspace-local-qa");
  await page.getByRole("button", { name: "Start secure session" }).click();
  await page.getByRole("link", { name: "Lead pipeline", exact: true }).click();
  const search = page.getByRole("textbox", { name: "Search leads" });
  const detail = page.locator("#crm-selected-lead");
  await search.fill("Report ID: 00000000");
  await expect(detail).toContainText("Report ID: 00000000");
  await expect(page.getByText("No leads match this view")).toHaveCount(0);
  await search.fill("00000000-0000-4000-8000-000000000002");
  await expect(detail).toContainText("QA Homeowner 02", { ignoreCase: true });
  await page.getByRole("combobox", { name: /^Installer contact/i }).selectOption("requested");
  await expect(page.getByText("No leads match this view")).toBeVisible();
  await search.fill("Report ID: deadbeef");
  await expect(page.getByText("No leads match this view")).toBeVisible();
});
