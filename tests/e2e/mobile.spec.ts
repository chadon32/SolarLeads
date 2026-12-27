import { expect, test } from "playwright/test";
import { TEST_ADDRESS } from "../fixtures/test-data";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";

test("landing and roof analysis do not overflow the viewport", async ({ page }) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.open();
  const landingOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(landingOverflow).toBeLessThanOrEqual(1);

  await home.openReadyEstimate();
  const analysisOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(analysisOverflow).toBeLessThanOrEqual(1);
});

test("roof directions follow the selected positions and match first-year AC production", async ({ page }) => {
  await installSafeApiMocks(page);
  await page.goto("/estimate?bill=211&panels=5&address=" + encodeURIComponent(TEST_ADDRESS));
  await page.getByRole("tab", { name: "Roof & shade", exact: true }).click();
  const breakdown = page.getByRole("region", { name: "Output by roof direction" });
  await expect(breakdown).toContainText("2,890 kWh estimated in year one across 5 panels");
  await expect(breakdown.getByRole("listitem")).toContainText("South (5 panels)");
  await expect(breakdown.getByRole("listitem")).toContainText("2,890 kWh (100%)");
  await page.getByRole("region", { name: "Size your layout" }).getByRole("button", { name: /Roof max/ }).click();
  // The default Qcells module is larger than the 20 reference positions: 19 x 680 DC x 0.85.
  await expect(breakdown).toContainText("10,982 kWh estimated in year one across 19 panels");
  await expect(breakdown.getByRole("listitem")).toContainText("10,982 kWh (100%)");
  await expect.poll(() => new URL(page.url()).searchParams.get("panels")).toBe("19");
  expect(await breakdown.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("review the current setup after comparing bills without sending a report", async ({ page }) => {
  await installSafeApiMocks(page);
  await page.goto("/estimate?bill=211&panels=5&address=" + encodeURIComponent(TEST_ADDRESS));
  await page.getByRole("tab", { name: "Savings", exact: true }).click();
  const comparison = page.getByRole("region", { name: "Compare two setups" });
  const review = comparison.getByRole("button", { name: "Review current setup for report" });
  await comparison.getByRole("button", { name: "Pin current setup" }).click();
  await expect(review).toHaveCount(0);
  const mutations: string[] = [];
  page.on("request", r => { if (new URL(r.url()).pathname.startsWith("/api/") && r.method() !== "GET") mutations.push(r.url()); });
  await page.locator("#estimate-monthly-bill").selectOption("350");
  const current = comparison.getByRole("row", { name: /^Monthly bill/ }).getByRole("cell").last();
  await expect(current).toHaveText("$350");
  expect(await comparison.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect((await review.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await review.click();
  const report = page.getByRole("tab", { name: "Send Report", exact: true });
  await expect(report).toHaveAttribute("aria-selected", "true");
  await expect(report).toBeFocused();
  await expect(report).toBeInViewport();
  await expect(page.getByLabel("Average monthly electric bill")).toHaveValue(/^\$300.\$399$/);
  expect(mutations).toEqual([]);
});

test("panel comparison fits the viewport, sorts numerically and keeps the selected count", async ({ page }) => {
  await installSafeApiMocks(page);
  await page.goto("/estimate?bill=75&panels=5&address=" + encodeURIComponent(TEST_ADDRESS));
  await page.getByRole("tab", { name: "Panels", exact: true }).click();
  const tool = page.getByRole("article", { name: "Compare panels for your roof" });
  const picker = tool.getByRole("combobox", { name: "Compare with" });
  const apply = tool.getByRole("button", { name: "Select this panel" });
  await expect(picker.locator("option")).toHaveCount(5);
  await expect(apply).toBeEnabled();
  for (const control of [picker, apply]) expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await picker.selectOption("jinko-tiger-neo");
  await expect(tool.getByRole("status")).toContainText("Switching to Jinko 415W");
  await expect(tool.getByRole("row", { name: /Installed/ })).toContainText("$4,440");
  await expect(tool.getByRole("row", { name: /Installed/ })).toContainText("$4,607");
  await apply.click();
  const inputs = () => ["panel", "panels"].map(key => new URL(page.url()).searchParams.get(key));
  await expect.poll(inputs).toEqual(["jinko-tiger-neo", "5"]);
  await expect(picker).toHaveValue("qcells-q-peak-duo");
  await tool.getByRole("button", { name: "Restore previous layout" }).click();
  await expect.poll(inputs).toEqual(["qcells-q-peak-duo", "5"]);
  await tool.getByText("Specifications and heat performance", { exact: true }).click();
  await expect(tool.getByText(/about 359 W/)).toBeVisible();
  expect(await tool.evaluate(el => [...el.querySelectorAll("p, th, td, h4, button, select")]
    .filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 1).map(n => n.textContent))).toEqual([]);
  await tool.getByText("Compare all panels", { exact: true }).click();
  const all = tool.getByRole("table", { name: "All modules for this layout" });
  const watts = all.getByRole("button", { name: "Watts" });
  await watts.focus();
  await watts.press("Enter");
  await expect(all.getByRole("columnheader", { name: "Watts" })).toHaveAttribute("aria-sort", "ascending");
  await expect(all.locator("tbody td:first-of-type")).toHaveText(["400", "410", "410", "415", "420", "430"]);
  await watts.press("Enter");
  await expect(all.locator("tbody td:first-of-type")).toHaveText(["430", "420", "415", "410", "410", "400"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("switching to a larger module explains a lost position and restore recovers it", async ({ page }) => {
  await installSafeApiMocks(page);
  await page.goto("/estimate?bill=1&panel=panasonic-evervolt&panels=20&address=" + encodeURIComponent(TEST_ADDRESS));
  await page.getByRole("tab", { name: "Panels", exact: true }).click();
  const tool = page.getByRole("article", { name: "Compare panels for your roof" });
  await tool.getByRole("combobox", { name: "Compare with" }).selectOption("qcells-q-peak-duo");
  await expect(tool.getByRole("status")).toContainText("Fewer fit: 19 panels instead of 20");
  const headToHead = tool.getByRole("table", { name: /Cash purchase comparison/ });
  await expect(headToHead.getByRole("cell", { name: "No payback", exact: true })).toHaveCount(2);
  await expect(tool.getByRole("table", { name: "All modules for this layout" })).toHaveCount(0);
  await tool.getByRole("button", { name: "Select this panel" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("panels")).toBe("19");
  await tool.getByRole("button", { name: "Restore previous layout" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("panels")).toBe("20");
  await expect(tool.getByRole("status")).toContainText("Fewer fit: 19 panels instead of 20");
});

test("mobile controls meet a 44px minimum target size", async ({ page }) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.open();
  const cta = page.getByRole("link", { name: /Analyze My Roof|Analyze/i }).first();
  const box = await cta.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
});

test("navigation fits, dismisses with Escape and opens the live savings tab", async ({ page }) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  const nav = page.getByRole("navigation", { name: "Main", exact: true });
  const brand = nav.getByText("Solartelligence", { exact: true });
  const menu = nav.getByLabel("Open site navigation");
  const compact = (page.viewportSize()?.width ?? 0) < 1024;
  await home.open();
  await expect(brand).toBeVisible();
  expect(await brand.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  if (compact) {
    await menu.click();
    const guide = nav.getByRole("link", { name: "Solar guide", exact: true });
    await expect(guide).toBeInViewport();
    await guide.focus();
    await guide.press("Escape");
    await expect(guide).not.toBeVisible();
    await expect(menu).toBeFocused();
    await menu.click();
    await expect(guide).toBeInViewport();
    await page.getByRole("heading", { level: 1 }).click({ position: { x: 5, y: 4 } });
    await expect(guide).not.toBeVisible();
  }
  await home.openReadyEstimate();
  expect(await brand.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  if (compact) await menu.click();
  await expect(nav.getByRole("link", { name: "How it works" })).toHaveCount(0);
  await nav.getByRole("button", { name: "Bill savings", exact: true }).click();
  const savings = page.getByRole("tab", { name: "Savings", exact: true });
  await expect(savings).toBeFocused();
  await expect(savings).toHaveAttribute("aria-selected", "true");
  if (compact) await expect(nav.locator("details")).not.toHaveAttribute("open");
});

test("panel presets stay legible in two lines with touch-sized targets", async ({ page }) => {
  await installSafeApiMocks(page);
  await page.goto("/estimate?bill=75&panels=5&address=" + encodeURIComponent(TEST_ADDRESS));
  const layout = page.getByRole("region", { name: "Size your layout" });
  await layout.getByRole("button", { name: /Roof max/ }).click();
  const presets = layout.getByRole("button", { name: /Bill target|Roof max|Undo/ });
  await expect(presets).toHaveCount(3);
  for (const preset of await presets.all()) {
    const box = (await preset.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeLessThanOrEqual(56);
  }
});

test("mobile address action does not cover the address text field", async ({
  page,
}) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.open();

  if ((page.viewportSize()?.width ?? 0) >= 640) return;

  const inputBox = await home.addressInput().boundingBox();
  const actionBox = await page
    .getByRole("button", {
      name: "Start roof analysis with the selected address",
    })
    .boundingBox();

  expect(inputBox).not.toBeNull();
  expect(actionBox).not.toBeNull();
  expect(actionBox!.y).toBeGreaterThanOrEqual(inputBox!.y + inputBox!.height + 8);
});

test("mobile report navigation is visible without horizontal scrolling", async ({
  page,
}) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();

  const tabList = page.getByRole("tablist", {
    name: "Solar report detail sections",
  });
  const overflow = await tabList.evaluate(
    (element) => element.scrollWidth - element.clientWidth
  );

  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.getByRole("tab", { name: "Send Report" })).toBeVisible();
});

test("3D roof model remains usable without horizontal page overflow", async ({
  page,
}) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();

  await page.getByRole("tab", { name: "3D model" }).click();
  const scene = page.getByTestId("roof-scene-3d");
  await expect(scene).toBeVisible({ timeout: 20_000 });
  await expect(scene).toHaveAttribute("data-rendered-panel-count", "19");

  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  const sceneBox = await scene.boundingBox();
  const viewportWidth = page.viewportSize()?.width ?? 0;

  expect(pageOverflow).toBeLessThanOrEqual(1);
  expect(sceneBox).not.toBeNull();
  expect(sceneBox!.x).toBeGreaterThanOrEqual(0);
  expect(sceneBox!.x + sceneBox!.width).toBeLessThanOrEqual(viewportWidth + 1);
});

test("mobile report summary keeps homeowner KPIs compact and uses homeowner language", async ({
  page,
}) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();

  if ((page.viewportSize()?.width ?? 0) >= 640) return;

  const kpiGrid = page.getByTestId("report-kpi-grid");
  await expect(kpiGrid).toBeVisible();
  const columnCount = await kpiGrid.evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(" ").filter(Boolean).length
  );

  expect(columnCount).toBe(2);
  await expect(kpiGrid.getByText("Solar readiness", { exact: true })).toBeVisible();
  await expect(kpiGrid.getByText("Annual savings", { exact: true })).toBeVisible();
  await expect(page.getByText("Solar score", { exact: true })).toHaveCount(0);
});

test("native app readiness waits for the completed rooftop image", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const messages: string[] = [];
    Object.assign(window, {
      __solartelligenceNativeMessages: messages,
      ReactNativeWebView: {
        postMessage(message: string) {
          messages.push(message);
        },
      },
    });
  });
  await installSafeApiMocks(page, { satelliteDelayMs: 800 });
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();

  await expect(
    page.getByText("Analyzing roof with Google Solar data...")
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const messages = (
          window as Window & { __solartelligenceNativeMessages?: string[] }
        ).__solartelligenceNativeMessages;

        return Boolean(
          messages?.some((rawMessage) => {
            try {
              const message = JSON.parse(rawMessage) as {
                status?: string;
                type?: string;
              };
              return message.type === "analysis-status" && message.status === "done";
            } catch {
              return false;
            }
          })
        );
      })
    )
    .toBe(true);
});
