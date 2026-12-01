import { expect, test } from "playwright/test";
import { TEST_ADDRESS, TEST_EMAIL, TEST_PHONE } from "../fixtures/test-data";
import { leadSuccess } from "../fixtures/mock-api-responses";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";

for (const [raw, billValue, bucket] of [["$3,027.00", 3027, "$400 or more"], ["1", 1, "Under $100"]] as const) {
  test("an exact $" + billValue + " survives correction, review and report generation", async ({ page }) => {
    await installSafeApiMocks(page, billValue === 1 ? { leadPayload: { lead: {
      ...leadSuccess.lead, monthlyBill: 1, estimatedSavings: 0,
      reportSummary: { ...leadSuccess.lead.reportSummary, annualSavings: 0, monthlySavings: 0, paybackYears: null },
    } } } : {});
    const home = new HomeEstimatePage(page);
    await home.openReadyEstimate();
    await home.openReportForm();
    const sends: Record<string, unknown>[] = [];
    page.on("request", r => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/leads") sends.push(r.postDataJSON()); });
    await page.getByLabel("Name", { exact: true }).fill("QA Bill");
    await page.getByLabel("Email", { exact: true }).fill(TEST_EMAIL);
    const picker = page.getByLabel("Average monthly electric bill");
    await picker.selectOption("Enter an exact amount");
    const input = page.getByLabel("Exact monthly amount", { exact: true });
    await input.fill("5001");
    const send = page.getByRole("tabpanel", { name: "Send Report" }).getByRole("button", { name: "Send my full report" });
    await send.click();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator("#lead-form-errors")).toBeFocused();
    await page.locator("#lead-form-errors").getByRole("link", { name: /whole-dollar amount/ }).click();
    await expect(input).toBeFocused();
    await input.fill(raw);
    const toggle = page.getByText("Review my report request", { exact: true });
    await toggle.click();
    const review = toggle.locator("..");
    await expect(review).toContainText("$" + billValue.toLocaleString("en-US") + " per month");
    await review.getByRole("button", { name: "Edit exact bill amount" }).click();
    await expect(input).toBeFocused();
    expect(sends).toHaveLength(0);
    await send.click();
    await expect(page).toHaveURL(/\/thank-you$/);
    expect(sends).toHaveLength(1);
    expect(sends[0]).toMatchObject({ monthlyBill: billValue, electricBillRange: bucket, reportSnapshot: { monthlyBill: billValue } });
    if (billValue === 1) {
      expect(sends[0].annualSavings).toBe(0);
      await expect(page.getByText("Annual savings", { exact: true }).locator("..")).toContainText("$0");
      await expect(page.getByText("No modeled payback", { exact: true })).toBeVisible();
    }
  });
}

test("review, edit, and send the same report details without opting into a call", async ({ page }) => {
  await installSafeApiMocks(page);
  const requests: Record<string, unknown>[] = [];
  page.on("request", r => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/leads") requests.push(r.postDataJSON());
  });
  await page.goto("/estimate?bill=211&address=" + encodeURIComponent(TEST_ADDRESS));
  await new HomeEstimatePage(page).openReportForm();
  await expect(page.locator("html")).toHaveCSS("scroll-behavior", "auto");
  const toggle = page.getByText("Review my report request", { exact: true });
  const review = toggle.locator("..");
  await expect(review).not.toHaveAttribute("open", "");
  await toggle.focus();
  await toggle.press("Enter");
  await expect(review).toContainText("$211 per month");
  await expect(review).toContainText("No email entered");
  await expect(review).toContainText("No installer follow-up requested");
  await review.getByRole("button", { name: "Edit delivery email" }).click();
  const email = page.getByLabel("Email", { exact: true });
  await expect(email).toBeFocused();
  await email.fill(TEST_EMAIL);
  await page.getByLabel("Name", { exact: true }).fill("qa homeowner");
  await review.getByRole("button", { name: "Edit monthly bill range" }).click();
  const bill = page.getByLabel("Average monthly electric bill");
  await expect(bill).toBeFocused();
  await bill.selectOption({ index: 4 }); // Placeholder, then four ascending bill ranges.
  await expect(review).toContainText("$350 per month");
  await expect(review).toContainText("Qa Homeowner");
  await expect(review).toContainText(TEST_EMAIL);
  await expect(review).toContainText(TEST_ADDRESS);
  expect(requests).toHaveLength(0);
  await page.getByRole("tabpanel", { name: "Send Report" }).getByRole("button", { name: "Send my full report" }).click();
  await expect(page).toHaveURL(/\/thank-you$/);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ name: "Qa Homeowner", email: TEST_EMAIL, monthlyBill: 350, installerContactConsent: false, utilityBillUploaded: false });
});

test("the review drops withdrawn callback details and reflects the actual bill upload state", async ({ page }) => {
  await installSafeApiMocks(page);
  let attempts = 0;
  await page.route("**/api/utility-bills", route => route.fulfill(++attempts === 1
    ? { status: 503, json: { uploaded: false, message: "Unavailable" } }
    : { json: { uploaded: true, uploadClaim: "fixture-private-claim" } }));
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();
  await home.openReportForm();
  const toggle = page.getByText("Review my report request", { exact: true });
  const review = toggle.locator("..");
  await toggle.click();
  const consent = page.getByRole("checkbox", { name: /Optional installer follow-up/ });
  await consent.check();
  await expect(review).toContainText("Choose a contact method");
  const method = page.getByLabel("Preferred contact method");
  await method.selectOption("Phone");
  await page.getByLabel("Callback number").fill(TEST_PHONE);
  await page.getByLabel("Best time to contact").selectOption("Evening");
  await expect(review).toContainText("Evening");
  await page.getByText("Add a question for the installer (optional)", { exact: true }).click();
  await page.getByLabel("Your question or note").fill("Ask about the garage");
  await page.getByText("Add a question for the installer (optional)", { exact: true }).click();
  await review.getByRole("button", { name: "Edit installer note" }).click();
  await expect(page.getByLabel("Your question or note")).toBeFocused();
  await method.selectOption("Email");
  await expect(review).not.toContainText("Evening");
  await expect(review).not.toContainText("0147");
  await consent.uncheck();
  await expect(review).not.toContainText("Ask about the garage");
  await expect(review).toContainText("Report only");
  const file = { name: "fixture-bill.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 synthetic") };
  const upload = page.locator('input[type="file"]');
  await upload.setInputFiles(file);
  await expect(review).toContainText("Not attached");
  await upload.setInputFiles(file);
  await expect(review).toContainText(file.name);
  await expect(review).not.toContainText("fixture-private-claim");
  await page.getByRole("button", { name: "Remove bill" }).click();
  await expect(review).toContainText("No bill attached");
  await expect(review).not.toContainText(file.name);
});
