import { test, expect } from "playwright/test";
import { TEST_EMAIL, TEST_PHONE } from "../fixtures/test-data";
import { installSafeApiMocks } from "../helpers/network";
import { HomeEstimatePage } from "./pages/home-estimate-page";
import { questionsFor } from "../../src/lib/site-visit-questions";

for (const withdraw of [false, true]) {
  test("site visit handoff " + (withdraw ? "removes the note when consent is withdrawn" : "sends only the editable note after opt-in"), async ({ page }) => {
    await installSafeApiMocks(page);
    await new HomeEstimatePage(page).openReadyEstimate();
    const sent: Record<string, unknown>[] = [];
    page.on("request", req => { if (req.method() === "POST" && new URL(req.url()).pathname === "/api/leads") sent.push(req.postDataJSON()); });
    await page.getByRole("tab", { name: "Roof & shade" }).click();
    const agenda = page.getByRole("region", { name: "Installer verification checklist" });
    const shortcut = agenda.getByRole("button", { name: "Review report and follow-up options" });
    await expect(shortcut).toHaveCount(0);
    await agenda.getByRole("checkbox", { name: "Bill savings and export credits" }).check();
    await agenda.getByRole("checkbox", { name: "Roof condition and usable space" }).check();
    await agenda.getByText("Add this agenda to my calendar", { exact: true }).click();
    await agenda.getByLabel("Visit date").fill("2028-02-29");
    await agenda.getByLabel("Start time (Phoenix)").fill("11:45");
    await shortcut.click();
    await expect(page.getByRole("tab", { name: "Send Report", exact: true })).toBeFocused();
    const consent = page.getByRole("checkbox", { name: /Optional installer follow-up/ });
    const field = page.getByLabel("Your question or note", { exact: true });
    await expect(consent).not.toBeChecked();
    await expect(field).toHaveCount(0);
    await consent.check();
    await page.getByText("Add questions from my site visit checklist (optional)", { exact: true }).click();
    await expect(field).toHaveValue("");
    const choices = page.getByRole("group", { name: "From my Roof & shade checklist" });
    const all = choices.getByRole("button", { name: "Add all selected questions" });
    const bill = choices.getByRole("button", { name: "Add question: Bill savings and export credits" });
    const [roofText, billText] = questionsFor(["roof", "bill"]).map(q => q[2]);
    await field.fill("X".repeat(3600));
    await expect(all).toBeDisabled();
    await expect(choices.getByRole("status")).toContainText("shorten your note");
    await field.fill("I have a detached garage.");
    await bill.click();
    await expect(field).toBeFocused();
    await expect(bill).toBeDisabled();
    await all.click();
    const edited = "I have a detached garage.\n" + billText + "\n" + roofText;
    await expect(field).toHaveValue(edited);
    await expect(all).toBeDisabled();
    await expect(choices.getByRole("button", { name: /Electrical service/ })).toHaveCount(0);
    if (withdraw) {
      await consent.uncheck();
      await expect(field).toHaveCount(0);
      await consent.check();
      await page.getByText("Add questions from my site visit checklist (optional)", { exact: true }).click();
      await expect(field).toHaveValue("");
      await consent.uncheck();
    } else {
      await field.fill("Please start with this:\n" + billText);
      await page.getByLabel("Preferred contact method").selectOption("Email");
      await page.getByLabel("Owns home or rents").selectOption("Own");
      await page.getByLabel("Solar timeline").selectOption("1-3 months");
    }
    expect(sent).toHaveLength(0);
    await page.getByLabel("Name", { exact: true }).fill("QA Checklist");
    await page.getByLabel("Email", { exact: true }).fill(TEST_EMAIL);
    await page.getByRole("tabpanel", { name: "Send Report" }).getByRole("button", { name: "Send my full report" }).click();
    await expect(page).toHaveURL(/\/thank-you$/);
    expect(sent).toHaveLength(1);
    expect(sent[0].installerContactConsent).toBe(!withdraw);
    if (withdraw) expect(sent[0]).not.toHaveProperty("notes");
    else expect(sent[0].notes).toBe("Home ownership: Own\nSolar timeline: 1-3 months\nHomeowner notes: Please start with this:\n" + billText);
    expect(JSON.stringify(sent[0])).not.toMatch(/2028-02-29|11:45|Which roof sections/);
  });
}

test("a homeowner can withdraw an installer question and still request just the report", async ({ page }) => {
  await installSafeApiMocks(page);
  const home = new HomeEstimatePage(page);
  await home.openReadyEstimate();
  await home.openReportForm();
  const consent = page.getByRole("checkbox", { name: /Optional installer follow-up/ });
  const ownership = page.getByLabel("Owns home or rents");
  const timeline = page.getByLabel("Solar timeline");
  await expect(ownership).toHaveCount(0);
  await expect(timeline).toHaveCount(0);
  await consent.check();
  await ownership.selectOption("Rent");
  await timeline.selectOption("Just researching");
  await page.getByText("Add a question for the installer (optional)", { exact: true }).click();
  await page.getByLabel("Your question or note").fill("Please do not send this draft.");
  await consent.uncheck();
  await consent.check();
  await expect(ownership).toHaveValue("");
  await expect(timeline).toHaveValue("");
  await consent.uncheck();
  await page.getByLabel("Name", { exact: true }).fill("QA Report Only");
  await page.getByLabel("Email", { exact: true }).fill(TEST_EMAIL);
  const sent = page.waitForRequest(r => r.method() === "POST" && new URL(r.url()).pathname === "/api/leads");
  await page.getByRole("tabpanel", { name: "Send Report" }).getByRole("button", { name: "Send my full report" }).click();
  const payload = (await sent).postDataJSON();
  expect(payload).toMatchObject({ installerContactConsent: false, quoteRequested: false });
  for (const key of ["ownsHome", "solarTimeline", "notes"]) expect(payload).not.toHaveProperty(key);
  expect(JSON.stringify(payload)).not.toContain("Please do not send this draft.");
  await expect(page).toHaveURL(/\/thank-you$/);
});

for (const [tab, method] of [["Savings", "Phone"], ["Financing", "Email"]] as const) {
  test(tab + " contact options preserve consent and submit only the chosen channel", async ({ page }) => {
    await installSafeApiMocks(page);
    await new HomeEstimatePage(page).openReadyEstimate();
    const submissions: Record<string, unknown>[] = [];
    page.on("request", r => {
      if (r.method() === "POST" && new URL(r.url()).pathname === "/api/leads") submissions.push(r.postDataJSON());
    });
    await page.getByRole("tab", { name: tab, exact: true }).click();
    if (method === "Email") await page.evaluate(() => { window.gtag = () => { throw new Error("Analytics unavailable"); }; });
    await page.getByRole("button", { name: "See report and contact options" }).click();
    await expect(page.getByRole("tab", { name: "Send Report", exact: true })).toBeFocused();
    const consent = page.getByRole("checkbox", { name: /Optional installer follow-up/ });
    const callback = page.getByLabel("Callback number", { exact: true });
    const submit = page.getByRole("tabpanel", { name: "Send Report" }).getByRole("button", { name: "Send my full report", exact: true });
    await expect(consent).not.toBeChecked();
    await expect(callback).toHaveCount(0);
    const addQuestion = page.getByText("Add a question for the installer (optional)", { exact: true });
    const note = page.getByLabel("Your question or note", { exact: true });
    await expect(addQuestion).toHaveCount(0);
    await consent.check();
    await addQuestion.click();
    await page.getByRole("group", { name: "Question starters" }).getByRole("button", { name: "My roof" }).click();
    await expect(note).toBeFocused();
    await expect(note).toHaveValue(/check on my roof/);
    await note.fill("Would you check my garage roof too?");
    const preferred = page.getByLabel("Preferred contact method");
    const time = page.getByLabel("Best time to contact");
    await preferred.selectOption("Phone");
    await expect(callback).toHaveAttribute("aria-required", "true");
    await submit.click();
    await page.getByRole("link", { name: /valid 10-digit US phone number/ }).click();
    await expect(callback).toBeFocused();
    await callback.fill(TEST_PHONE);
    await time.selectOption("Weekend");
    if (method === "Email") {
      await consent.uncheck();
      await expect(callback).toHaveCount(0);
      await expect(note).toHaveCount(0);
      await consent.check();
      await addQuestion.click();
      await expect(note).toHaveValue("");
      await expect(preferred).toHaveValue("");
      await preferred.selectOption("Phone");
      await expect(callback).toHaveValue("");
      await expect(time).toHaveValue("");
      await callback.fill(TEST_PHONE);
      await time.selectOption("Morning");
      await preferred.selectOption("Email");
      await expect(callback).toHaveCount(0);
      await expect(time).toHaveCount(0);
    }
    expect(submissions).toHaveLength(0);
    await page.getByLabel("Name", { exact: true }).fill("QA Homeowner");
    await page.getByLabel("Email", { exact: true }).fill(TEST_EMAIL);
    await page.getByLabel("Owns home or rents").selectOption("Own");
    await page.getByLabel("Solar timeline").selectOption("1-3 months");
    await page.getByLabel("Average monthly electric bill").selectOption({ index: 2 });
    await submit.click();
    await expect(page).toHaveURL(/\/thank-you$/);
    expect(submissions).toHaveLength(1);
    const notes = String(submissions[0].notes);
    if (method === "Phone") expect(notes).toContain("Homeowner notes: Would you check my garage roof too?");
    else expect(notes).not.toContain("Homeowner notes:");
    expect(submissions[0]).toMatchObject({ installerContactConsent: true, quoteRequested: true,
      preferredContactMethod: method, bestTimeToContact: method === "Phone" ? "Weekend" : "", phone: method === "Phone" ? "2025550147" : "" });
  });
}
