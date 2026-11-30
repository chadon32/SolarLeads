import { expect, test } from "playwright/test";

test("first-response inbox respects submission period and opens the right lead without writing", async ({ page }) => {
  await page.goto("/dashboard");
  await page.locator('input[type="password"]').fill("dashboard-workspace-local-qa");
  await page.getByRole("button", { name: "Start secure session" }).click();
  const inbox = page.getByRole("region", { name: "First-response inbox" });
  await expect(inbox).toBeVisible();
  const writes: string[] = [];
  page.on("request", r => { if (["POST", "PATCH", "DELETE", "PUT"].includes(r.method())) writes.push(r.url()); });
  await expect(inbox.getByRole("button").first()).toContainText("QA Homeowner 55");
  await inbox.getByText("View 8 more requests").click();
  await expect(inbox.getByRole("button")).toHaveCount(11);
  await page.getByRole("combobox", { name: "Submission period" }).selectOption("7");
  await expect(inbox.getByRole("button").first()).toContainText("QA Homeowner 07");
  await inbox.getByRole("button").first().click();
  await expect(page.locator("#crm-selected-lead")).toBeFocused();
  await expect(page.locator("#crm-selected-lead")).toContainText("QA Homeowner 07");
  await expect(page.locator("#crm-selected-lead")).toContainText("Quote Requested");
  expect(writes.filter(url => new URL(url).pathname.startsWith("/api/"))).toEqual([]);
});
