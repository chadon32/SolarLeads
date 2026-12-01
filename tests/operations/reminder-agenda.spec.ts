import { expect, test, type Locator, type Page } from "playwright/test";
import { readFile } from "node:fs/promises";
import { fromPhoenixInput, toPhoenixInput } from "../../src/lib/lead-reminder";

async function readCalendar(page: Page, link: Locator, filename: string) {
  const downloading = page.waitForEvent("download");
  await link.click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe(filename);
  return readFile((await file.path())!, "utf8");
}

test("installer presets save a team-only reminder and manual contact leaves it and delivery history intact", async ({ page }, info) => {
  const num = info.project.name.endsWith("mobile") ? "25" : "13";
  const label = "QA Homeowner " + num;
  await page.goto("/dashboard");
  await page.locator('input[type="password"]').fill("dashboard-workspace-local-qa");
  await page.getByRole("button", { name: "Start secure session" }).click();
  await expect(page.getByRole("link", { name: "Lead pipeline", exact: true })).toBeVisible();
  const open = async (name: string) => {
    await page.getByRole("row").filter({ has: page.getByRole("cell", { name, exact: true }) })
      .getByRole("button", { name: "View lead", exact: true }).click();
    await expect(page.getByRole("dialog", { name, exact: true })).toBeVisible();
  };
  await page.goto("/dashboard/installer");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const worklist = page.getByRole("combobox", { name: /Installer worklist/ });
  await worklist.selectOption("report");
  await open("QA Homeowner 02");
  const editor = page.getByRole("region", { name: "Next follow-up reminder" });
  await expect(editor).toHaveCount(0);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await worklist.selectOption("requested");
  const search = page.getByRole("textbox", { name: "Search records" });
  await search.fill("Report ID 00000000");
  await expect(page.getByRole("cell", { name: label, exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "QA Homeowner 02", exact: true })).toHaveCount(0);
  await search.fill("Report ID FFFFFFFF");
  await expect(page.getByRole("cell", { name: label, exact: true })).toHaveCount(0);
  await search.fill("");
  await open(label);
  const writes: string[] = [];
  page.on("request", r => { if (r.method() !== "GET" && new URL(r.url()).pathname.startsWith("/api/")) writes.push(new URL(r.url()).pathname); });
  const input = editor.getByLabel("Reminder time (Phoenix)");
  await editor.getByRole("button", { name: "In one hour" }).click();
  await expect(input).not.toHaveValue("");
  await editor.getByRole("button", { name: "Next weekday at 9 AM" }).click();
  const value = await input.inputValue();
  expect(value).toMatch(/T09:00$/);
  expect(writes).toEqual([]);
  const calendarLink = editor.getByRole("link", { name: "Download saved reminder (.ics)" });
  await expect(calendarLink).toHaveCount(0);
  const saved = page.waitForResponse(r => new URL(r.url()).pathname === "/api/leads/reminder");
  await editor.getByRole("button", { name: "Save reminder" }).click();
  expect((await (await saved).json()).at).toBe(fromPhoenixInput(value));
  await expect(editor.getByRole("status")).toHaveText("Reminder saved.");
  const file = await readCalendar(page, calendarLink, "SolarTelligence-follow-up.ics");
  expect(file).toContain("DTSTART:" + fromPhoenixInput(value)!.replace(/[-:]/g, "").replace(".000Z", "Z"));
  expect(file).toContain("SUMMARY:Solar follow-up - report 00000000");
  expect(file).not.toMatch(/QA Homeowner|QA Test Way|example\.test|00000000-0000|ATTENDEE:|ORGANIZER:/);
  const sequence = page.getByText("Recommended sequence", { exact: true }).locator("..");
  const sequenceBefore = await sequence.innerText();
  const contacted = page.waitForResponse(r => new URL(r.url()).pathname === "/api/leads/follow-up");
  await page.getByRole("button", { name: "Mark contacted", exact: true }).click();
  const update = await (await contacted).json();
  expect(update.lead.nextFollowUpAt).toBe(fromPhoenixInput(value));
  expect(update.lead.status).toBe("Contacted");
  await expect(page.getByRole("button", { name: "Mark contacted", exact: true })).toBeEnabled();
  expect(await sequence.innerText()).toBe(sequenceBefore);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/dashboard?view=follow-ups");
  await page.getByRole("region", { name: "Follow-up reminders" }).getByRole("button", { name: new RegExp(label) }).click();
  await expect(input).toHaveValue(value);
  await editor.getByRole("button", { name: "Clear reminder" }).click();
  await expect(editor.getByRole("status")).toHaveText("Reminder cleared.");
  expect(writes).toEqual(["/api/leads/reminder", "/api/leads/follow-up", "/api/leads/reminder"]);
  const restored = await page.request.patch("/api/leads/status", { headers: { Origin: new URL(page.url()).origin },
    data: { leadId: "00000000-0000-4000-8000-" + num.padStart(12, "0"), status: "new" } });
  expect(restored.ok()).toBe(true);
});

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
  const weekly = agenda.getByRole("link", { name: /Download next 7 days/ });
  const week = await readCalendar(page, weekly, "SolarTelligence-weekly-reminders.ics");
  expect(week).toContain("DTSTART:" + fromPhoenixInput(tomorrow)!.replace(/[-:]/g, "").replace(".000Z", "Z"));
  expect(week.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  await item.click();
  await expect(input).toHaveValue(tomorrow);
  await input.fill(later);
  await expect(editor.getByRole("link", { name: "Download saved reminder (.ics)" })).toHaveCount(0);
  await editor.getByRole("button", { name: "Save reminder" }).click();
  await expect(editor).toContainText("Reminder saved.");
  await editor.getByRole("button", { name: "Clear reminder" }).click();
  await expect(editor).toContainText("Reminder cleared.");
  await page.getByRole("link", { name: "Follow-ups", exact: true }).click();
  await page.reload();
  await expect(agenda).toBeVisible();
  await expect(item).toHaveCount(0);
  await expect(weekly).toHaveCount(0);
  expect(writes).toEqual(Array(3).fill("/api/leads/reminder"));
});
