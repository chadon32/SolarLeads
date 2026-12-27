import { expect, test } from "playwright/test";
import { installSafeApiMocks, monitorUnexpectedErrors } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";

test.beforeEach(async ({ page }) => {
  await installSafeApiMocks(page);
});

test("landing page explains the product and exposes legal/support navigation", async ({
  page,
}) => {
  const unexpectedErrors = monitorUnexpectedErrors(page);
  const home = new HomeEstimatePage(page);
  await home.open();

  await expect(page.getByRole("link", { name: /Solartelligence/i })).toHaveAttribute(
    "href",
    "/"
  );
  await expect(page.getByTestId("illustrative-sample-report")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Try a sample roof" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Privacy notice" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Estimate terms" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Analyze My Roof/i }).first()).toBeVisible();

  await page.getByRole("link", { name: "Privacy notice" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Privacy/i);
  await expect(page.getByText("reports@solartelligence.com")).toBeVisible();

  expect(unexpectedErrors).toEqual([]);
});

test("the sample roof is interactive without changing the visitor's bill or looking up a home", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const calls: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) calls.push(path);
  });
  const home = new HomeEstimatePage(page);
  await home.open();
  await home.monthlyBillInput().fill("218");
  const sample = page.getByTestId("illustrative-sample-report");
  const count = sample.getByRole("slider", { name: "Sample panel count" });
  const result = sample.getByRole("status");
  await expect(count).toHaveValue("16");
  await expect(result).toContainText("9,520 kWh");
  await sample.getByRole("button", { name: "Add one sample panel" }).click();
  await expect(sample.getByRole("img")).toHaveAccessibleName(/17 solar panels/);
  await expect(sample.locator('use[href="#sample-module"]')).toHaveCount(17);
  await count.press("End");
  await expect(sample.getByRole("button", { name: "Add one sample panel" })).toBeDisabled();
  await sample.getByRole("combobox", { name: "Sample monthly bill" }).selectOption("75");
  await expect(result).toContainText("$14 / month");
  await expect(result).toContainText("fixed charge");
  await count.press("Home");
  await expect(sample.getByRole("button", { name: "Remove one sample panel" })).toBeDisabled();
  await expect(sample.locator('use[href="#sample-module"]')).toHaveCount(8);
  await expect(result).toContainText("4,760 kWh");
  await sample.getByText("How this example works").click();
  await expect(sample.getByText(/before losses/)).toBeVisible();
  expect(await sample.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(home.monthlyBillInput()).toHaveValue("218");
  await expect(home.addressInput()).toHaveValue("");
  expect(calls).toEqual([]);
  const cta = page.getByRole("link", { name: "Analyze my roof", exact: true }).last();
  await cta.click();
  await expect(home.addressInput()).toBeFocused();
  await home.monthlyBillInput().fill("-1");
  await cta.click();
  await expect(home.monthlyBillInput()).toBeFocused();
  await expect(home.monthlyBillInput()).toHaveValue("-1");
});

test("the public count loads only when visible and labels requests, not homeowners", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  let lookups = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/neighborhood") lookups++;
  });
  const home = new HomeEstimatePage(page);
  await home.open();
  await home.monthlyBillInput().fill("189");
  expect(lookups).toBe(0);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.getByText("410+ solar reports requested through Solartelligence.")).toBeVisible();
  await expect(home.monthlyBillInput()).toHaveValue("189");
  await page.goto("/estimate?app=ios");
  await expect(home.addressInput()).toBeEnabled();
  await expect(page.getByTestId("illustrative-sample-report")).toHaveCount(0);
  await home.openReadyEstimate();
  expect(lookups).toBe(1);
});

test("dashboard access token has a programmatic label", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByLabel("Dashboard access token")).toBeVisible();
  await expect(page.getByLabel("Dashboard access token")).toHaveAttribute(
    "required",
    ""
  );
});

test("privacy notice exposes direct access, correction, and deletion requests", async ({
  page,
}) => {
  await page.goto("/privacy");

  await expect(page.getByText(/No homeowner account is created/i)).toBeVisible();
  await expect(page.getByRole("link", { name: "Request my data" })).toHaveAttribute(
    "href",
    /subject=Data%20access%20request/
  );
  await expect(page.getByRole("link", { name: "Correct my data" })).toHaveAttribute(
    "href",
    /subject=Report%20data%20correction/
  );
  await expect(page.getByRole("link", { name: "Delete my data" })).toHaveAttribute(
    "href",
    /subject=Report%20data%20deletion/
  );
});

test("generated application stylesheet loads and applies", async ({ page }) => {
  const stylesheetResponses: Array<{ status: number; url: string }> = [];
  const failedRequests: Array<{ error: string; url: string }> = [];

  page.on("response", (response) => {
    if (response.url().includes(".css")) {
      stylesheetResponses.push({
        status: response.status(),
        url: response.url(),
      });
    }
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes(".css")) {
      failedRequests.push({
        error: request.failure()?.errorText ?? "unknown",
        url: request.url(),
      });
    }
  });

  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.open();
  await page.waitForLoadState("networkidle");

  const bodyFont = await page.locator("body").evaluate(
    (element) => getComputedStyle(element).fontFamily
  );
  expect(
    { bodyFont, failedRequests, stylesheetResponses },
    "The production stylesheet must load before responsive and interaction checks are meaningful."
  ).toMatchObject({
    failedRequests: [],
  });
  expect(stylesheetResponses.length).toBeGreaterThan(0);
  expect(stylesheetResponses.every((response) => response.status === 200)).toBe(
    true
  );
  expect(bodyFont).not.toMatch(/Times New Roman/i);
});
