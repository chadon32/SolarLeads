import { expect, test } from "playwright/test";
import { TEST_EMAIL } from "../fixtures/test-data";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";

const receipt = {
  address: "22 Example Roof St", firstName: "QA", quoteRequested: true,
  preferredContactMethod: "Phone", bestTimeToContact: "Weekend",
  referralCode: "TESTSAFE", reportUrl: "/api/report/pdf?token=private-test-value",
};

test("private receipt, clipboard recovery and a neighbor's report submission use the correct links", async ({ page, context }) => {
  await installSafeApiMocks(page);
  await page.addInitScript(saved => {
    sessionStorage.setItem("solartelligenceThankYou", JSON.stringify(saved));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async () => { throw new Error("clipboard unavailable"); },
    } });
  }, receipt);
  await page.goto("/thank-you");
  await expect(page.getByText(/Preferred time: Weekend/)).toBeVisible();
  const invite = page.getByRole("region", { name: "Let them check their own roof" });
  const field = invite.getByLabel("Invitation link");
  const url = new URL("/?ref=TESTSAFE", page.url()).href;
  await expect(field).toHaveValue(url);
  await invite.getByRole("button", { name: "Copy invitation" }).click();
  await expect(field).toBeFocused();
  await expect(invite.getByRole("status")).toContainText("Select and copy");
  for (const name of ["WhatsApp", "Text message"]) {
    const text = decodeURIComponent((await invite.getByRole("link", { name }).getAttribute("href"))!);
    expect(text).toContain(url);
    expect(text).not.toMatch(/private-test-value|Example Roof|api\/report/);
  }
  const recipient = await context.newPage();
  await installSafeApiMocks(recipient);
  await recipient.goto(url);
  await expect.poll(() => recipient.evaluate(() => sessionStorage.getItem("referredBy"))).toBe("TESTSAFE");
  expect(await recipient.evaluate(() => sessionStorage.getItem("solartelligenceThankYou"))).toBeNull();
  const home = new HomeEstimatePage(recipient);
  await home.openReadyEstimate();
  await home.openReportForm();
  await recipient.getByLabel("Name", { exact: true }).fill("QA Neighbor");
  await recipient.getByLabel("Email", { exact: true }).fill(TEST_EMAIL);
  await recipient.getByLabel("Owns home or rents").selectOption("Own");
  await recipient.getByLabel("Solar timeline").selectOption("Just researching");
  await recipient.getByLabel("Average monthly electric bill").selectOption({ index: 2 });
  const request = recipient.waitForRequest(r => r.method() === "POST" && new URL(r.url()).pathname === "/api/leads");
  await recipient.getByRole("tabpanel", { name: "Send Report" }).getByRole("button", { name: "Send my full report" }).click();
  expect((await request).postDataJSON()).toMatchObject({ referredBy: "TESTSAFE", installerContactConsent: false });
  await expect(recipient).toHaveURL(/\/thank-you$/);
});

test("unattributed invites copy a public URL and cancelling native share is not a failure", async ({ page }) => {
  await page.addInitScript(saved => {
    sessionStorage.setItem("solartelligenceThankYou", JSON.stringify({ ...saved, referralCode: null, quoteRequested: false }));
    Object.defineProperty(navigator, "share", { configurable: true, value: async (value: ShareData) => {
      sessionStorage.setItem("qa-share", JSON.stringify(value));
      throw new DOMException("cancelled", "AbortError");
    } });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (value: string) => { sessionStorage.setItem("qa-copy", value); },
    } });
  }, receipt);
  await page.goto("/thank-you");
  const invite = page.getByRole("region", { name: "Let them check their own roof" });
  const url = new URL("/", page.url()).href;
  await invite.getByRole("button", { name: "Share invitation" }).click();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("qa-share")!))).toMatchObject({ url });
  await expect(invite.getByRole("status")).toBeEmpty();
  await invite.getByRole("button", { name: "Copy invitation" }).click();
  await expect(invite.getByRole("status")).toHaveText("Invitation link copied.");
  expect(await page.evaluate(() => sessionStorage.getItem("qa-copy"))).toBe(url);
  await expect(page.getByText(/Preferred time: Weekend/)).toHaveCount(0);
});

test("a direct visit without a receipt does not claim a report or installer request exists", async ({ page }) => {
  await page.goto("/thank-you");
  await expect(page.getByRole("heading", { name: "No report saved in this tab" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start an estimate" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("link", { name: "Open PDF report" })).toHaveCount(0);
});
