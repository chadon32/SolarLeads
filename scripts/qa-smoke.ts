import assert from "node:assert/strict";
import { chromium, expect } from "playwright/test";
import { HomeEstimatePage } from "../tests/e2e/pages/home-estimate-page";
import { installSafeApiRoutes } from "../tests/helpers/network";

const base = new URL(process.env.BASE_URL ?? "http://localhost:3000");
const local = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
const leadId = "00000000-0000-0000-0000-000000000000";

async function main() {
  assert.ok(base.protocol === "https:" || (local && base.protocol === "http:"), "Use HTTPS or a loopback server");
  assert.ok(!base.username && !base.password && !base.search && !base.hash && base.pathname === "/", "Use the site origin only");
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    baseURL: base.origin, viewport: { width: 393, height: 852 }, serviceWorkers: "block",
  });
  const errors: string[] = [];
  const unmocked: string[] = [];
  let submissions = 0;
  page.on("pageerror", error => errors.push(error.name + ": " + error.message));
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/leads") submissions++;
  });

  try {
    // Playwright resolves later routes first. Fixtures handle APIs; nothing else may write.
    await page.route("**/*", route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== base.origin) return route.abort();
      if (request.method() !== "GET" || url.pathname.startsWith("/api/")) {
        unmocked.push(request.method() + " " + url.pathname);
        return route.abort();
      }
      return route.continue();
    });
    await installSafeApiRoutes(page);
    const home = new HomeEstimatePage(page);
    await home.open();
    await expect(home.monthlyBillInput()).toBeEnabled();
    await home.monthlyBillInput().fill("218");
    const demo = page.getByTestId("illustrative-sample-report");
    await demo.getByRole("slider").press("End");
    await expect(demo.getByRole("img")).toHaveAccessibleName(/24 solar panels/);
    await expect(home.monthlyBillInput()).toHaveValue("218");
    console.log("PASS homepage and sample roof: real bill field unchanged");

    await home.selectTestAddress();
    await expect(page.getByTestId("roof-scene-3d").locator("canvas")).toBeVisible({ timeout: 25_000 });
    const layout = page.getByRole("region", { name: "Size your layout" });
    await layout.getByRole("button", { name: "Compare panel counts" }).click();
    await expect(layout).toContainText(/Checked .*sizes/);
    await page.getByRole("tab", { name: "Financing", exact: true }).click();
    await page.getByRole("button", { name: "Loan", exact: true }).click();
    await expect(page.getByRole("button", { name: "Check a written loan offer" })).toBeVisible();
    console.log("PASS synthetic address, 3D roof, layout and financing controls");

    await home.openReportForm();
    await page.getByRole("button", { name: "Send my full report" }).last().click();
    await expect(page.locator("#lead-name-error")).toBeVisible();
    await expect(page.locator("#lead-email-error")).toBeVisible();
    assert.equal(submissions, 0, "Blank form attempted to send a report");
    assert.deepEqual(unmocked, [], "Unexpected requests blocked");
    assert.deepEqual(errors, [], "Unexpected browser exceptions");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Page overflow");
    console.log("PASS report validation: missing fields marked, no submission");

    // APIRequestContext is independent of page routes. Keep the remote check read-only.
    const pdf = await page.request.get("/api/report/pdf?leadId=" + leadId + "&raw=1", { maxRedirects: 0 });
    assert.equal(pdf.status(), 403, "Unsigned PDF must be rejected");
    console.log("PASS unsigned PDF rejected");

    if (process.env.QA_LOCAL_MUTATION_CHECKS === "true") {
      assert.ok(local, "Mutation rejection tests require an isolated loopback server");
      const status = await page.request.patch("/api/leads/status", {
        data: { leadId, status: "New" }, maxRedirects: 0,
      });
      assert.equal(status.status(), 403, "Unauthenticated status change must be rejected");
      const send = await page.request.post("/api/follow-ups/send-now", { maxRedirects: 0 });
      assert.equal(send.status(), 403, "Unauthenticated follow-up must be rejected");
      console.log("PASS local dashboard mutation checks");
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(`QA smoke failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
