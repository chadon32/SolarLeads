import { expect, test } from "playwright/test";
import { toPhoenixInput } from "../../src/lib/lead-reminder";

test("opens an older due lead even when only recent submissions are selected", async ({ page }) => {
  await page.goto("/dashboard?view=follow-ups");
  await page.locator('input[type="password"]').fill("dashboard-workspace-local-qa");
  await page.getByRole("button", { name: "Start secure session" }).click();
  await page.getByRole("link", { name: "Follow-ups", exact: true }).click();
  const period = page.getByRole("combobox", { name: "Submission period" });
  await period.selectOption("7");
  const agenda = page.getByRole("region", { name: "Follow-up reminders" });
  await agenda.getByRole("button", { name: /QA Homeowner 19.*Due now/ }).click();
  await expect(period).toHaveValue("all");
  await expect(page.locator("#crm-selected-lead")).toContainText("QA Homeowner 19");
});

test("schedule, protect against stale changes, reload, reschedule and clear without sending outreach", async ({ page }, info) => {
  const num = info.project.name.endsWith("mobile") ? "07" : "01";
  const id = "00000000-0000-4000-8000-" + num.padStart(12, "0");
  await page.goto("/dashboard");
  const at = new Date(Date.now() + 5 * 86400000).toISOString();
  const tomorrow = toPhoenixInput(at);
  const later = toPhoenixInput(new Date(Date.parse(at) + 86400000).toISOString());
  const patch = (leadId: string, expected: string | null, next: string | null) => page.request.patch("/api/leads/reminder", {
    data: { leadId, at: next, expected }, headers: { Origin: new URL(page.url()).origin },
  });
  expect((await patch(id, null, at)).ok()).toBe(false);
  await page.locator('input[type="password"]').fill("dashboard-workspace-local-qa");
  await page.getByRole("button", { name: "Start secure session" }).click();
  await page.getByRole("link", { name: "Lead pipeline", exact: true }).click();
  await page.getByRole("textbox", { name: "Search leads" }).fill("QA Homeowner " + num);
  const details = page.locator("#crm-selected-lead");
  const editor = details.getByRole("region", { name: "Next follow-up reminder" });
  const input = editor.getByLabel("Reminder time (Phoenix)");
  const writes: string[] = [];
  page.on("request", r => { if (r.method() !== "GET" && new URL(r.url()).pathname.startsWith("/api/")) writes.push(new URL(r.url()).pathname); });
  await input.fill("2020-01-01T09:30");
  await editor.getByRole("button", { name: "Save reminder" }).click();
  await expect(editor.getByRole("alert")).toContainText("future");
  await input.fill(tomorrow);
  await editor.getByRole("button", { name: "Save reminder" }).click();
  await expect(editor.getByRole("status")).toHaveText("Reminder saved.");
  expect((await patch(id, null, null)).status()).toBe(409);
  // No consent (02), closed-won with consent (04), or missing lead.
  for (const suffix of ["02", "04", "99"]) {
    expect((await patch("00000000-0000-4000-8000-" + suffix.padStart(12, "0"), null, at)).status()).toBe(409);
  }
  expect((await patch(id, null, "2020-01-01T00:00:00Z")).status()).toBe(400);
  await page.getByRole("link", { name: "Follow-ups", exact: true }).click();
  await page.reload();
  const agenda = page.getByRole("region", { name: "Follow-up reminders" });
  const item = agenda.getByRole("button", { name: new RegExp("QA Homeowner " + num) });
  await item.click();
  await expect(input).toHaveValue(tomorrow);
  await input.fill(later);
  await editor.getByRole("button", { name: "Save reminder" }).click();
  await expect(editor).toContainText("Reminder saved.");
  await editor.getByRole("button", { name: "Clear reminder" }).click();
  await expect(editor).toContainText("Reminder cleared.");
  await page.getByRole("link", { name: "Follow-ups", exact: true }).click();
  await page.reload();
  await expect(agenda).toBeVisible();
  await expect(item).toHaveCount(0);
  expect(writes).toEqual(Array(3).fill("/api/leads/reminder"));
});
