import { test, expect } from "playwright/test";
import { qaFixturePort } from "../../scripts/dashboard-qa-ports.mjs";

test("report delivery triage excludes test leads and requires explicit confirmation for the saved recipient", async ({ page }) => {
  await page.goto("/dashboard");
  await page.locator('input[type="password"]').fill("dashboard-workspace-local-qa");
  await page.getByRole("button", { name: "Start secure session" }).click();
  const nav = page.getByRole("link", { name: "Follow-ups", exact: true });
  await nav.click();
  const queue = page.getByRole("region", { name: "Report email delivery", exact: true });
  const filter = queue.getByLabel("Delivery work list");
  const detail = page.getByRole("region", { name: "Homeowner report email", exact: true });
  const sends: Record<string, unknown>[] = [];
  page.on("request", r => { if (r.method() === "POST" && new URL(r.url()).pathname === "/api/report/email") sends.push(r.postDataJSON()); });
  await expect(queue).toContainText("1 accepted by the email provider");
  await expect(filter.locator("option").first()).toHaveText("Failed or not sent (2)");
  await page.getByRole("checkbox", { name: "Include test leads" }).check();
  await expect(queue.getByRole("button", { name: /QA Homeowner 06/ })).toHaveCount(0);
  await filter.selectOption("review");
  await queue.getByRole("button", { name: /QA Homeowner 03/ }).click();
  await expect(detail).toContainText("Check provider first");
  await expect(detail.getByRole("button")).toHaveCount(0);
  await nav.click();
  await queue.getByRole("button", { name: /QA Homeowner 02/ }).click();
  await expect(detail).toContainText("Email failed");
  const prepare = detail.getByRole("button", { name: "Review report email retry" });
  await prepare.click();
  const group = detail.getByRole("group", { name: "Confirm report email" });
  await expect(group).toContainText("qa-2@example.test");
  await group.getByRole("button", { name: "Cancel" }).click();
  expect(sends).toHaveLength(0);
  await prepare.click();
  await group.getByRole("button", { name: "Confirm send report email" }).click();
  // This suite uses the real handler with email disabled and only a disposable database.
  await expect(detail.getByRole("status")).toContainText("Email sending is temporarily disabled");
  await expect(prepare).toHaveCount(0);
  expect(sends).toEqual([{ leadId: "00000000-0000-4000-8000-000000000002", expectedEmail: "qa-2@example.test" }]);
});

test("a confirmed retry updates the detail and removes the report from the retry list", async ({ page, request }) => {
  const id = "00000000-0000-4000-8000-000000000005";
  const fixture = "http://127.0.0.1:" + qaFixturePort + "/rest/v1/leads?id=eq." + id;
  let attempts = 0;
  await page.route("**/api/report/email", async route => {
    attempts++;
    expect(route.request().postDataJSON()).toEqual({ leadId: id, expectedEmail: "qa-5@example.test" });
    expect((await request.patch(fixture, { data: { notification_status: "homeowner_email_sent", email_sent_at: new Date().toISOString() } })).ok()).toBe(true);
    await route.fulfill({ json: { leadId: id, delivery: "accepted" } });
  });
  try {
    await page.goto("/dashboard");
    await page.locator('input[type="password"]').fill("dashboard-workspace-local-qa");
    await page.getByRole("button", { name: "Start secure session" }).click();
    const nav = page.getByRole("link", { name: "Follow-ups", exact: true });
    await nav.click();
    const queue = page.getByRole("region", { name: "Report email delivery" });
    await queue.getByRole("button", { name: /QA Homeowner 05/ }).click();
    const detail = page.getByRole("region", { name: "Homeowner report email" });
    await detail.getByRole("button", { name: "Review report email retry" }).click();
    await detail.getByRole("button", { name: "Confirm send report email" }).click();
    await expect(detail).toContainText("Accepted by email provider");
    await expect(detail.getByRole("button")).toHaveCount(0);
    await nav.click();
    await expect(queue.getByRole("button", { name: /QA Homeowner 05/ })).toHaveCount(0);
    await expect(queue).toContainText("2 accepted by the email provider");
    expect(attempts).toBe(1);
  } finally {
    await request.patch(fixture, { data: { notification_status: "homeowner_email_skipped", email_sent_at: null } });
  }
});
