import { test, expect } from "playwright/test";
import { TEST_EMAIL, TEST_PHONE } from "../fixtures/test-data";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";

for (const [tab, method] of [["Savings", "Phone"], ["Financing", "Email"]] as const) {
  test(tab + " contact options preserve consent and submit only the chosen channel", async ({ page }) => {
    await installSafeApiMocks(page);
    await new HomeEstimatePage(page).openReadyEstimate();
    const submissions: Record<string, unknown>[] = [];
    page.on("request", r => {
      if (r.method() === "POST" && new URL(r.url()).pathname === "/api/leads") submissions.push(r.postDataJSON());
    });
    await page.getByRole("tab", { name: tab, exact: true }).click();
    if (method === "Email") await page.evaluate(() => { window.gtag = () => { throw new Error("Analytics unavailable"); }; });
    await page.getByRole("button", { name: "See report and contact options" }).click();
    await expect(page.getByRole("tab", { name: "Send Report", exact: true })).toBeFocused();
    const consent = page.getByRole("checkbox", { name: /Optional installer follow-up/ });
    const callback = page.getByLabel("Callback number", { exact: true });
    const submit = page.getByRole("tabpanel", { name: "Send Report" }).getByRole("button", { name: "Send my full report", exact: true });
    await expect(consent).not.toBeChecked();
    await expect(callback).toHaveCount(0);
    await consent.check();
    const preferred = page.getByLabel("Preferred contact method");
    const time = page.getByLabel("Best time to contact");
    await preferred.selectOption("Phone");
    await expect(callback).toHaveAttribute("aria-required", "true");
    await submit.click();
    await page.getByRole("link", { name: /valid 10-digit US phone number/ }).click();
    await expect(callback).toBeFocused();
    await callback.fill(TEST_PHONE);
    await time.selectOption("Weekend");
    if (method === "Email") {
      await consent.uncheck();
      await expect(callback).toHaveCount(0);
      await consent.check();
      await expect(preferred).toHaveValue("");
      await preferred.selectOption("Phone");
      await expect(callback).toHaveValue("");
      await expect(time).toHaveValue("");
      await callback.fill(TEST_PHONE);
      await time.selectOption("Morning");
      await preferred.selectOption("Email");
      await expect(callback).toHaveCount(0);
      await expect(time).toHaveCount(0);
    }
    expect(submissions).toHaveLength(0);
    await page.getByLabel("Name", { exact: true }).fill("QA Homeowner");
    await page.getByLabel("Email", { exact: true }).fill(TEST_EMAIL);
    await page.getByLabel("Owns home or rents").selectOption("Own");
    await page.getByLabel("Solar timeline").selectOption("1-3 months");
    await page.getByLabel("Average monthly electric bill").selectOption({ index: 2 });
    await submit.click();
    await expect(page).toHaveURL(/\/thank-you$/);
    expect(submissions).toHaveLength(1);
    expect(submissions[0]).toMatchObject({ installerContactConsent: true, quoteRequested: true,
      preferredContactMethod: method, bestTimeToContact: method === "Phone" ? "Weekend" : "", phone: method === "Phone" ? "2025550147" : "" });
  });
}
