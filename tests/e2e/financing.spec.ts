import { expect, test } from "playwright/test";
import { expectedMonthlyLoanPayment } from "../helpers/calculations";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";

test("financing stays explicitly illustrative and exposes buy, lease, and loan", async ({
  page,
}) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();
  await page.getByRole("tab", { name: "Financing" }).click();

  await expect(page.getByRole("button", { name: "Buy", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lease", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Loan", exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Illustrative financing scenarios" })
  ).toBeVisible();
  await expect(page.getByText("Not a loan offer", { exact: true })).toBeVisible();
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(1);
  const buyButton = page.getByRole("button", { name: "Buy", exact: true });
  await buyButton.click();
  await expect(buyButton).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/financing values are illustrative only/i)).toBeVisible();
  await expect(page.getByText(/installer, lender, and/i)).toBeVisible();

  const assumptions = page.locator('button[aria-controls="financing-assumptions"]');
  await expect(assumptions).toHaveText("View assumptions and exclusions");
  await expect(assumptions).toHaveAttribute("aria-expanded", "false");
  await assumptions.click();
  await expect(assumptions).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#financing-assumptions")).toBeVisible();
});

test("loan assumptions and the current scenario follow active controls", async ({
  page,
}) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();
  await page.getByRole("tab", { name: "Financing" }).click();

  await page.getByRole("button", { name: "Buy", exact: true }).click();
  const costRow = page.getByText("System cost", { exact: true }).locator("../..");
  const costText = await costRow.innerText();
  const dollars = costText.match(/\$([\d,]+)/);
  expect(dollars, "The purchase price must be visible before comparing a loan").toBeTruthy();
  const installedCost = Number(dollars![1].replaceAll(",", ""));
  expect(installedCost).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Loan", exact: true }).click();

  const downPayment = page.getByRole("slider", {
    name: "Down payment",
    exact: true,
  });
  await downPayment.focus();
  for (let step = 0; step < 20; step += 1) {
    await downPayment.press("ArrowRight");
  }

  const apr = page.getByRole("slider", { name: "APR", exact: true });
  await apr.focus();
  await apr.press("ArrowRight");
  await page.getByRole("combobox", { name: "Term", exact: true }).selectOption("25");

  const currentScenario = page.locator('[aria-label="Current financing scenario"]');
  await expect(currentScenario).toContainText("$200/mo bill");
  await expect(currentScenario).toContainText("19 panels");
  await expect(currentScenario).toContainText("20% down, 6.59% APR, 25-year term");
  await expect(apr).toHaveAttribute("aria-valuetext", "6.59%");
  const payment = page.getByText("Monthly loan payment", { exact: true }).locator("+ span");
  for (const years of [10, 25]) {
    await page.getByRole("combobox", { name: "Term", exact: true }).selectOption(String(years));
    const expected = expectedMonthlyLoanPayment({
      principal: installedCost - Math.round(installedCost * 0.2), annualRatePct: 6.59, years,
    });
    await expect(payment).toHaveText(new Intl.NumberFormat("en-US", {
      style: "currency", currency: "USD", maximumFractionDigits: 0,
    }).format(expected));
  }

  const assumptions = page.locator('button[aria-controls="financing-assumptions"]');
  await assumptions.click();
  const assumptionsPanel = page.locator("#financing-assumptions");
  await expect(assumptionsPanel).toContainText("20% down, 6.59% APR, 25-year term");
  await expect(assumptionsPanel).toContainText("Scheduled loan payments (25 years)");
  await expect(assumptionsPanel).toContainText(
    "Includes the full 25-year loan payment obligation"
  );
  await expect(assumptionsPanel).toContainText(
    "20-year cost with solar (includes full 25-year loan)"
  );
  await expect(assumptionsPanel).not.toContainText("Baseline loan scenario");
  await expect(assumptionsPanel).not.toContainText("6.49% APR / 20 years");
  await page.getByRole("tab", { name: "Savings" }).click();
  await page.getByRole("tab", { name: "Financing" }).click();
  await expect(currentScenario).toContainText("20% down, 6.59% APR, 25-year term");
  await page.getByRole("button", { name: "Reset loan terms" }).click();
  await expect(currentScenario).toContainText("0% down, 6.49% APR, 20-year term");
});

test("cash and lease comparisons keep real inputs separate from missing quotes", async ({ page }) => {
  await installSafeApiMocks(page);
  await new HomeEstimatePage(page).openReadyEstimate();
  await page.getByRole("tab", { name: "Financing" }).click();
  const costs = page.getByRole("region", { name: "Monthly costs in year one" });
  await expect(costs).toContainText("No quote");
  await page.getByRole("button", { name: "Lease", exact: true }).click();
  const quote = page.getByLabel("Monthly price from your lease or PPA quote");
  await quote.fill("-123");
  await expect(quote).toHaveAttribute("aria-invalid", "true");
  await expect(costs).toContainText("No quote");
  await quote.fill("0");
  await expect(costs).not.toContainText("No quote");
  await quote.fill("199.50");
  await expect(page.locator('[aria-label="Current financing scenario"]')).toContainText("$199.50/mo");
  await expect(page.getByText(/more than the modeled bill savings/)).toBeVisible();
  await page.getByRole("button", { name: "Buy", exact: true }).click();
  const sensitivity = page.getByRole("region", { name: "How much does the price matter?" });
  await expect(sensitivity.getByRole("row")).toHaveCount(4);
  const referencePrice = await sensitivity.getByRole("row", { name: /Estimate/ }).getByRole("cell").first().innerText();
  await expect(page.getByText("System cost", { exact: true }).locator("../..")).toContainText(referencePrice);
  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await page.getByRole("tab", { name: "Financing" }).click();
  await page.getByRole("button", { name: "Lease", exact: true }).click();
  await expect(quote).toHaveValue("199.50");
  await expect(costs).not.toContainText("No quote");
});

test("private contract terms use the chosen rate unit and never change the cash comparison or URL", async ({ page }) => {
  await installSafeApiMocks(page);
  await new HomeEstimatePage(page).openReadyEstimate();
  const financing = page.getByRole("tab", { name: "Financing" });
  await financing.click();
  const quote = page.getByRole("region", { name: "Check your provider quote" });
  const lease = page.getByRole("button", { name: "Lease", exact: true });
  const costs = page.getByRole("region", { name: "Monthly costs in year one" });
  const cash = costs.locator("dt").filter({ hasText: /^Buy/ }).locator("../dd").first();
  const cashBefore = await cash.innerText();
  await lease.click();
  const originalURL = page.url();
  const unit = quote.getByLabel("How is the price listed?");
  await quote.getByLabel("Monthly price from your lease or PPA quote").fill("100");
  await quote.getByText("Check the full contract", { exact: true }).click();
  const years = quote.getByLabel("Contract length (years)");
  await years.fill("20");
  await years.fill("");
  await expect(years).toBeFocused();
  await years.fill("3");
  await quote.getByLabel("Annual increase (%)").fill("10");
  const upfront = quote.getByLabel("Upfront fees and deposit ($)");
  await expect(quote.getByRole("status")).toContainText("all three terms");
  await upfront.fill("100");
  await expect(quote.getByRole("status")).toContainText("$4,072.00");
  await expect(quote.getByRole("status")).toContainText("$121.00/mo");
  await expect(page.getByText(/3-year net (loss|savings)/)).toBeVisible();
  await upfront.fill("-1");
  await expect(upfront).toHaveAttribute("aria-invalid", "true");
  await expect(quote.getByRole("status")).not.toContainText("$4,072.00");
  await upfront.fill("100");
  await unit.selectOption("cents");
  await expect(costs).toContainText("No quote");
  const cents = quote.getByLabel("PPA price in cents per kWh");
  await expect(cents).toHaveValue("");
  await cents.fill("12.5");
  await expect(quote.getByText(/Year-one break-even rate/)).toBeVisible();
  const price = quote.getByText("Provider payment", { exact: true }).locator("../dd");
  const quoted = await price.innerText();
  expect(quoted).toMatch(/\$[\d,.]+\/mo/);
  await unit.selectOption("dollars");
  const dollars = quote.getByLabel("PPA price in dollars per kWh");
  await dollars.fill("12.5");
  await expect(dollars).toHaveAttribute("aria-invalid", "true");
  await dollars.fill("0.125");
  await expect(price).toHaveText(quoted);
  await expect(cash).toHaveText(cashBefore);
  expect(page.url()).toBe(originalURL);
  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await financing.click();
  await lease.click();
  await expect(dollars).toHaveValue("0.125");
  await unit.selectOption("monthly");
  await expect(quote.getByRole("status")).toContainText("$4,072.00");
  await quote.getByRole("button", { name: "Clear this quote" }).click();
  await expect(costs).toContainText("No quote");
  await unit.selectOption("cents");
  await expect(cents).toHaveValue("12.5");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("overview and savings explain the modeled homeowner metrics", async ({ page }) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();

  await page.getByText("Share a privacy-safe summary").click();
  await expect(page.getByRole("button", { name: "Copy redacted card", exact: true })).toBeVisible();
  await expect(
    page.getByText(/Utility costs minus solar costs over 20 years\. It isn't the yearly savings times 20/i)
  ).toBeVisible();

  await page.getByRole("tab", { name: "Savings" }).click();
  await expect(page.getByText(/Annual savings is a first-year estimate/i)).toBeVisible();
  await expect(
    page.getByText(/Payback is the\s+time for savings to cover the system.s net cost, not a loan term/i)
  ).toBeVisible();
});
