import { expect, test, type Page } from "playwright/test";
import { leadSuccess } from "../fixtures/mock-api-responses";

async function openReceipt(page: Page, reportUrl: string) {
  await page.addInitScript(url => sessionStorage.setItem("solartelligenceThankYou", JSON.stringify({
    address: "QA fixture", reportUrl: url, emailDeliveryStatus: "failed",
  })), reportUrl);
  await page.goto("/thank-you");
}

test("a failed download stays on the private receipt and a retry saves the file only once", async ({ page }) => {
  let attempts = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const source = new URL(leadSuccess.lead.reportUrl, "https://fixture.invalid");
  await page.route("**/api/report/pdf?**", async route => {
    attempts++;
    const query = new URL(route.request().url()).searchParams;
    expect(query.get("exp")).toBe(source.searchParams.get("exp"));
    expect(query.get("token")).toBe(source.searchParams.get("token"));
    expect(query.get("download")).toBe("1");
    if (attempts === 1) return route.fulfill({ status: 429, body: "Try later" });
    await gate;
    return route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4\nsynthetic fixture\n%%EOF" });
  });
  await openReceipt(page, leadSuccess.lead.reportUrl);
  const area = page.getByRole("region", { name: "Your private report" });
  const button = area.getByRole("button", { name: "Download PDF" });
  await expect(area.locator("time")).toHaveAttribute("datetime", new Date(4102444800000).toISOString());
  expect(attempts).toBe(0);
  await button.click();
  await expect(area.getByRole("status")).toContainText("download limit");
  await expect(area.getByRole("link", { name: "Open PDF report" })).toHaveAttribute("href", leadSuccess.lead.reportUrl);
  await expect(area.getByRole("link", { name: /Compare an installer proposal/ })).toHaveAttribute("href", leadSuccess.lead.reportUrl + "#proposal-worksheet");
  const file = page.waitForEvent("download");
  await button.click();
  const preparing = area.getByRole("button", { name: "Preparing PDF..." });
  await expect(preparing).toBeDisabled();
  await preparing.dispatchEvent("click");
  release();
  expect((await file).suggestedFilename()).toBe("SolarTelligence-report.pdf");
  await expect(area.getByRole("status")).toContainText("Download started");
  await expect(page).toHaveURL(/\/thank-you$/);
  expect(attempts).toBe(2);
});

test("links expire while the receipt is open without fetching or renewing the report", async ({ page }) => {
  const start = new Date("2030-01-01T12:00:00Z");
  await page.clock.install({time: start});
  let pdfRequests = 0;
  await page.route("**/api/report/pdf?**", r => { pdfRequests++; return r.abort(); });
  await openReceipt(page, leadSuccess.lead.reportUrl.replace("4102444800000", String(start.getTime() + 60_000)));
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeVisible();
  await page.clock.fastForward(61_000);
  await expect(page.getByText(/This private report link has expired/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open PDF report" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Compare an installer proposal/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Download PDF" })).toHaveCount(0);
  expect(pdfRequests).toBe(0);
});
