import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "playwright/test";
import { TEST_ADDRESS } from "../fixtures/test-data";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";

test.use({ viewport: { width: 393, height: 852 } });

type NativeMessage = { section?: string; type?: string };
type NativeWindow = Window & {
  __nativeMessages?: string[];
};

async function sectionMessages(page: Page) {
  return page.evaluate(() => {
    const nativeWindow = window as unknown as NativeWindow;
    const messages = nativeWindow.__nativeMessages ?? [];

    return messages.flatMap((rawMessage) => {
      try {
        const message = JSON.parse(rawMessage) as NativeMessage;
        return message.type === "analysis-section" ? [message.section] : [];
      } catch {
        return [];
      }
    });
  });
}

test("app-mode panel changes reach the report, but private provider terms never leave the browser", async ({ page }) => {
  await installSafeApiMocks(page);
  const traffic: string[] = [];
  page.on("request", request => traffic.push(request.url() + (request.postData() ?? "")));
  const source = await readFile("mobile/src/components/AnalysisScreen.tsx", "utf8");
  const script = source.match(/const nativeBootstrapScript = `([\s\S]*?)`;/)?.[1];
  expect(script).toBeTruthy();
  await page.addInitScript(() => {
    const messages: string[] = [];
    Object.assign(window, {
      __nativeMessages: messages,
      ReactNativeWebView: { postMessage: (message: string) => messages.push(message) },
    });
  });
  await page.goto("/estimate?app=ios&bill=203&panels=5&address=" + encodeURIComponent(TEST_ADDRESS));
  await expect(page.locator("#report-dashboard")).toBeVisible();
  await page.evaluate(script!);
  await page.getByRole("tab", { name: "Panels", exact: true }).click();
  const picker = page.getByRole("combobox", { name: "Compare with" });
  await picker.selectOption("jinko-tiger-neo");
  await page.getByRole("button", { name: "Select this panel" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("panel")).toBe("jinko-tiger-neo");
  await page.getByRole("tab", { name: "Financing" }).click();
  await page.getByRole("button", { name: "Lease", exact: true }).click();
  const tool = page.getByRole("region", { name: "Check your provider quote" });
  await tool.getByRole("combobox").selectOption("cents");
  await tool.getByLabel("PPA price in cents per kWh").fill("11.8765");
  await tool.getByText("Check the full contract", { exact: true }).click();
  await tool.getByLabel("Contract length (years)").fill("15");
  await tool.getByLabel("Annual increase (%)").fill("2.123");
  await tool.getByLabel("Upfront fees and deposit ($)").fill("714.32");
  await expect(tool.getByRole("status")).toContainText("Year 15 payment");
  expect(await tool.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(new URL(page.url()).searchParams.get("app")).toBe("ios");
  const home = new HomeEstimatePage(page);
  await home.openReportForm();
  await home.fillRequiredReportFields({ preserveBill: true });
  const sent = page.waitForRequest("**/api/leads");
  await page.getByRole("button", { name: "Send my full report", exact: true }).last().click();
  const payload = (await sent).postDataJSON();
  expect(payload).toMatchObject({
    monthlyBill: 203, panelCount: 5, quoteRequested: false, installerContactConsent: false,
    selectedPanelBrand: "Jinko Solar", selectedPanelModel: "Tiger Neo N-type 54HL4", selectedPanelWatts: 415,
    annualEnergyKwh: 2998, reportSnapshot: { metrics: { annualKwh: 2998 } },
  });
  const messages = await page.evaluate(() => (window as unknown as NativeWindow).__nativeMessages ?? []);
  expect([...traffic, ...messages].some(entry => entry.includes("11.8765") || entry.includes("714.32"))).toBe(false);
});

test("native bootstrap syncs report tabs and scroll position without duplicate listeners", async ({ page }) => {
  await installSafeApiMocks(page);
  await page.addInitScript(() => {
    const messages: string[] = [];
    Object.assign(window, {
      __nativeMessages: messages,
      ReactNativeWebView: { postMessage: (message: string) => messages.push(message) },
    });
  });

  const source = await readFile("mobile/src/components/AnalysisScreen.tsx", "utf8");
  const bootstrap = source.match(/const nativeBootstrapScript = `([\s\S]*?)`;/)?.[1];
  expect(bootstrap).toBeTruthy();

  await page.goto(`/estimate?address=${encodeURIComponent(TEST_ADDRESS)}&app=ios`);
  await expect(page.locator("#report-dashboard")).toBeVisible();
  // Measure only synchronous bridge registrations, not unrelated components hydrating between calls.
  const registrations = await page.evaluate(`(() => {
    const original = window.addEventListener;
    let scrolls = 0;
    window.addEventListener = function (type, ...args) {
      if (type === "scroll") scrolls++;
      return original.call(this, type, ...args);
    };
    const inject = () => {
      const before = scrolls;
      ${bootstrap}
      return scrolls - before;
    };
    try {
      return [inject(), inject()];
    } finally {
      window.addEventListener = original;
    }
  })()`);
  expect(registrations).toEqual([1, 0]);
  await page.evaluate(() => {
    const nativeWindow = window as unknown as NativeWindow;
    nativeWindow.__nativeMessages?.splice(0);
  });

  await page.locator("#report-dashboard").scrollIntoViewIfNeeded();
  await page.getByRole("tab", { name: "Send Report", exact: true }).click();
  await expect.poll(() => sectionMessages(page)).toContain("report");

  await page.evaluate(() => {
    const nativeWindow = window as unknown as NativeWindow;
    nativeWindow.__nativeMessages?.splice(0);
  });
  await page.getByRole("tab", { name: "Overview", exact: true }).click();
  await expect.poll(() => sectionMessages(page)).toContain("overview");

  await page.evaluate(() => {
    const nativeWindow = window as unknown as NativeWindow;
    nativeWindow.__nativeMessages?.splice(0);
    document.getElementById("rooftop-analysis")?.scrollIntoView();
  });
  await expect.poll(() => sectionMessages(page)).toContain("roof");
});
