import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "playwright/test";

test("a private report uses its own price and rates; a legacy report never invents them", async ({ page }) => {
  const openReceipt = async (number: number) => {
    const id = "00000000-0000-4000-8000-" + String(number).padStart(12, "0");
    const exp = Date.now() + 3600000;
    const token = createHmac("sha256", "synthetic-preview-report-signing-secret-only").update(id + ":" + exp).digest("hex");
    await page.goto("/report/" + id + "?" + new URLSearchParams({ exp: String(exp), token }));
    await expect(page.getByRole("heading", { name: "Solar report for QA Homeowner 0" + number })).toBeVisible();
  };
  const saved = page.getByRole("region", { name: "Your electricity estimate" });
  await openReceipt(1);
  await expect(saved.getByRole("heading", { name: "$200 to $33 a month" })).toBeVisible();
  await expect(saved).toContainText("$40,000");
  await saved.locator("summary").click();
  await expect(saved.getByText(/\$0\.180\/kWh retail/)).toBeVisible();
  await expect(saved).toContainText("$0.04000/kWh exported");
  await expect(saved).toContainText("83% of modeled DC");
  await expect(saved).toContainText("$2.00/W installed");
  await expect(saved).toContainText("2026-02-01");
  const loan = saved.getByRole("region", { name: "Written loan offer" });
  const requests: string[] = [];
  page.on("request", request => {
    if (request.method() !== "GET" || new URL(request.url()).pathname.startsWith("/api/") ||
        request.url().includes("121.45")) requests.push(request.method());
  });
  await loan.getByRole("button", { name: "Check a written loan offer" }).click();
  await loan.getByLabel("Total term (months)").fill("240");
  await loan.getByLabel("Starting monthly payment ($)").fill("121.45");
  await loan.getByLabel(/Payments outside/).fill("0");
  await expect(loan.getByRole("status")).toContainText("$29,148.00");
  // The signed sample saved $2,000/year, not a newly priced estimate.
  await expect(loan.getByRole("status")).toContainText("$45.22 less per month");
  expect(page.url()).not.toContain("121.45");
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await openReceipt(2);
  await expect(saved).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Written loan offer" })).toHaveCount(0);
  await expect(page.getByText(/Arizona market reference dated/)).toHaveCount(0);
});

test("a homeowner can compare and take proposal figures from a signed local fixture receipt without writing or opening the PDF", async ({ page, context }) => {
  const id = "00000000-0000-4000-8000-000000000002";
  const exp = Date.now() + 3600000;
  const token = createHmac("sha256", "synthetic-preview-report-signing-secret-only").update(id + ":" + exp).digest("hex");
  const url = "/report/" + id + "?" + new URLSearchParams({ exp: String(exp), token });
  await page.addInitScript(reportUrl => sessionStorage.setItem("solartelligenceThankYou", JSON.stringify({
    address: "QA fixture", reportUrl, emailDeliveryStatus: "failed",
  })), url);
  const sideEffects: string[] = [];
  context.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/") && (path.includes("/pdf") || request.method() !== "GET")) sideEffects.push(path);
  });
  await page.goto("/thank-you");
  const popup = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Compare an installer proposal with this report" }).click();
  const viewer = await popup;
  const review = viewer.getByRole("region", { name: "Compare an installer proposal" });
  const fileLink = review.getByRole("link", { name: "Download proposal worksheet (.txt)" });
  await expect(fileLink).toBeVisible();
  await expect(viewer.getByRole("heading", { name: "Solar report for QA Homeowner 02" })).toBeVisible();
  await expect(review).toContainText("8 kW DC");
  const count = review.getByRole("textbox", { name: /Proposed panel count/ });
  await count.fill("19.5");
  await expect(count).toHaveAttribute("aria-invalid", "true");
  await expect(fileLink).toHaveCount(0);
  await count.fill("19");
  await review.getByRole("textbox", { name: /Proposed system size/ }).fill("8.4");
  await review.getByRole("textbox", { name: /Proposed annual production/ }).fill("14,500");
  await expect(review).toContainText("1 panel below the report.");
  await expect(review).toContainText("0.4 kW DC above the report.");
  await expect(review).toContainText("500 kWh/year below the report.");
  await expect(review.getByRole("status")).toContainText("3 of 3");
  expect(await viewer.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  const download = viewer.waitForEvent("download");
  await fileLink.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("SolarTelligence-proposal-worksheet.txt");
  const contents = await readFile((await file.path())!, "utf8");
  expect(contents).toContain("Installer proposal: 14,500 kWh/year");
  for (const secret of [id, token, "Homeowner 02", "QA Test Way", "example.test", "https://"]) expect(contents).not.toContain(secret);
  await review.getByRole("button", { name: "Clear proposal" }).click();
  await expect(count).toBeFocused();
  await expect(count).toHaveValue("");
  await count.fill("18");
  await viewer.reload();
  await expect(count).toBeVisible();
  await expect(count).toHaveValue("");
  await expect(review.getByRole("status")).toContainText("No proposal entered");
  await count.fill("19");
  const annual = review.getByRole("textbox", { name: /Proposed annual production/ });
  await annual.fill("13,750");
  await review.getByText("Check the panel count and wattage on a quote", { exact: true }).click();
  const tool = review.getByRole("group", { name: "Panel schedule calculator" });
  await tool.getByLabel("Number of panels").fill("20");
  await tool.getByLabel("Watts per panel").fill("415");
  await expect(tool).toContainText("20 panels / 8.3 kW DC");
  await expect(tool).toContainText("Panel count already in your worksheet: 19");
  await tool.getByRole("button", { name: "Fill missing worksheet values" }).click();
  const size = review.getByLabel(/Proposed system size/);
  await expect(size).toBeFocused();
  await expect(size).toHaveValue("8.3");
  await expect(count).toHaveValue("19");
  await expect(annual).toHaveValue("13,750");
  await expect(tool.getByRole("button", { name: "Fill missing worksheet values" })).toHaveCount(0);
  const encoded = await tool.getByRole("link", { name: /Download panel check/ }).getAttribute("href");
  const panelText = decodeURIComponent(encoded!);
  for (const privateValue of [id, token, "Homeowner 02", "example.test", "13,750"]) expect(panelText).not.toContain(privateValue);
  await review.getByRole("button", { name: "Clear proposal" }).click();
  await expect(size).toHaveValue("");
  await review.getByText("Check the panel count and wattage on a quote", { exact: true }).click();
  await expect(tool.getByLabel("Watts per panel")).toHaveValue("");
  expect(sideEffects).toEqual([]);
});
