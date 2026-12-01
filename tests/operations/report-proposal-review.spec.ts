import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "playwright/test";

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
  expect(sideEffects).toEqual([]);
});
