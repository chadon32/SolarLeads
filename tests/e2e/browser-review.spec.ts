import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "playwright/test";
import { installSafeApiMocks } from "../helpers/network";
import { TEST_ADDRESS } from "../fixtures/test-data";

test.beforeEach(async ({ page }) => { await installSafeApiMocks(page); });

test("hidden progress navigation is not exposed to keyboard or accessibility APIs", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Roof Analysis", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Skip to main content" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: /^Solartelligence$/ })).toBeFocused();
});

test("a custom bill stays selected, drives the Savings tab, and survives a refresh", async ({ page }) => {
  await page.goto(`/estimate?address=${encodeURIComponent(TEST_ADDRESS)}&bill=237`);
  await expect(page.locator("#report-dashboard")).toBeVisible();
  const bill = page.getByRole("combobox", { name: "Monthly electric bill", exact: true });
  await expect(bill).toHaveValue("237");
  await bill.selectOption("300");
  await page.getByRole("tab", { name: "Savings", exact: true }).click();
  await expect(page.getByText("Based on a $300 average bill.", { exact: false })).toBeVisible();
  await page.reload();
  await expect(bill).toHaveValue("300");
});

test("all report sections include labels and readable contrast", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/estimate?address=${encodeURIComponent(TEST_ADDRESS)}`);
  await expect(page.locator("#report-dashboard")).toBeVisible();
  for (const name of ["Overview", "Roof & shade", "Panels", "Savings", "Financing", "Send Report"]) {
    await page.getByRole("tablist", { name: "Solar report detail sections" }).getByRole("tab", { name, exact: true }).click();
    if (name === "Send Report") await expect(page.getByLabel("Name", { exact: true })).toBeVisible();
    const result = await new AxeBuilder({ page }).include("#report-dashboard").analyze();
    expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })), name).toEqual([]);
  }
});

test("missing page provides an accessible recovery route", async ({ page }) => {
  const response = await page.goto("/__audit_missing_page__");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We couldn't find that page.");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("link", { name: "Back to Solartelligence" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("background motion can be paused and stays stopped", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { value: { downlink: 10, effectiveType: "4g" } });
  });
  await page.goto("/");
  const pause = page.getByRole("button", { name: "Pause background", exact: true });
  await expect(pause).toBeVisible();
  await pause.click();
  await expect(page.getByRole("button", { name: "Resume background", exact: true })).toBeVisible();
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).paused)).toBe(true);
  const position = await video.evaluate((element) => (element as HTMLVideoElement).currentTime);
  await page.waitForTimeout(700);
  expect(await video.evaluate((element) => (element as HTMLVideoElement).currentTime)).toBe(position);
  await expect(video).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Resume background", exact: true }).click();
  await expect(pause).toBeVisible();
});

for (const [mode, connection] of [
  ["low bandwidth", { downlink: 1.5, effectiveType: "4g" }],
  ["slow mobile hotspot", { effectiveType: "3g" }],
  ["data saver", { saveData: true, downlink: 10 }],
] as const) {
  test(`desktop ${mode} leaves the background off until explicitly requested`, async ({ page }) => {
    await page.addInitScript((value) => {
      Object.defineProperty(navigator, "connection", { value });
    }, connection);
    const movieRequests: string[] = [];
    await page.route("**/*.mp4", route => {
      movieRequests.push(route.request().url());
      return route.abort("failed");
    });
    await page.goto("/");
    const video = page.locator("video");
    await expect(page.locator("#monthly-bill-input")).toBeEnabled();
    // Cover the delayed autoplay timer plus its idle deadline.
    await page.waitForTimeout(2800);
    expect(movieRequests).toEqual([]);
    await expect(video).not.toHaveAttribute("src", /.+/);
    await page.getByRole("button", { name: "Play background", exact: true }).click();
    await expect.poll(() => movieRequests.length).toBeGreaterThan(0);
    await expect(page.getByRole("button", { name: /background$/ })).toHaveCount(0);
    await expect(video).toHaveCSS("opacity", "1");
    await expect(video).toHaveAttribute("poster", "/hero-poster.jpg");
    await expect(page.locator("#monthly-bill-input")).toBeEnabled();
  });
}

test("a waiting video keeps the poster and stops when reduced motion is enabled", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { value: { downlink: 10 } });
  });
  let finish!: () => void;
  const stalled = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/*.mp4", async route => {
    await stalled;
    await route.abort();
  });
  try {
    await page.goto("/");
    const video = page.locator("video");
    await expect(page.getByRole("button", { name: "Pause background" })).toBeVisible();
    await expect(video).toHaveAttribute("src", /\.mp4$/);
    await expect(video).toHaveJSProperty("networkState", 2); // NETWORK_LOADING
    await expect(video).toHaveCSS("opacity", "1");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(video).not.toHaveAttribute("src", /.+/);
    // Chromium retains the previous currentSrc string even after unloading the resource.
    await expect(video).toHaveJSProperty("networkState", 0); // NETWORK_EMPTY
    await expect(video).toHaveJSProperty("readyState", 0); // HAVE_NOTHING
    await expect(video).toHaveJSProperty("paused", true);
    await expect(page.getByRole("button", { name: /background$/ })).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.getByRole("button", { name: "Play background", exact: true })).toBeVisible();
    await expect(video).not.toHaveAttribute("src", /.+/);
  } finally {
    finish();
  }
});
