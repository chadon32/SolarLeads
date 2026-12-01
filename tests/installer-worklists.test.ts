import assert from "node:assert/strict";
import test from "node:test";
import { installerConversationQueue, installerSummary, installerWorklist, type InstallerStage } from "../src/lib/installer-worklists";
import type { ContactRequest } from "../src/lib/dashboard-contact";

const record = (status: InstallerStage, request: ContactRequest, pdfGenerated = false, pdfDownloaded = false) =>
  ({ status, contact: { request }, leadScoreLabel: "Premium Lead", pdfGenerated, pdfDownloaded });

test("conversation queue uses real notes, consent and open stages; it never mutates source order", () => {
  const lead = (id: string, createdAt: string, status: InstallerStage = "new", request: ContactRequest = "requested", question: string | null = "My roof?") =>
    ({ ...record(status, request), id, createdAt, installerBrief: { question } });
  const rows = [lead("late", "2026-11-03"), lead("unknown-date", "invalid"), lead("first-b", "2026-11-02", "contacted"),
    lead("first-a", "2026-11-02", "quoted"), lead("closed", "2026-11-01", "closed-won"), lead("lost", "", "closed-lost"),
    lead("test", "", "test-lead"), lead("legacy", "", "unrecorded"), lead("report", "", "new", "report"),
    lead("no-consent", "", "quoted", "unknown"), lead("no-question", "", "new", "requested", null),
    lead("empty", "", "new", "requested", "  ")];
  const order = rows.map(x => x.id);
  assert.deepEqual(installerConversationQueue(rows).map(x => x.id), ["first-a", "first-b", "late", "unknown-date"]);
  assert.deepEqual(rows.map(x => x.id), order);
});

test("test status wins, an unknown stage is not a sale, and an old quote stage cannot confer consent", () => {
  for (const request of ["requested", "report", "unknown"] as const) {
    assert.equal(installerWorklist(record("test-lead", request)), "test");
  }
  assert.equal(installerWorklist(record("unrecorded", "requested")), "review");
  assert.equal(installerWorklist(record("unrecorded", "report")), "report");
  assert.equal(installerWorklist(record("quoted", "unknown")), "review");
});

test("the unfiltered pipeline counts only confirmed requests with recorded stages and PDF indicators", () => {
  assert.deepEqual(installerSummary([
    record("new", "requested"), record("closed-won", "requested", true, true), record("closed-lost", "requested"),
    record("contacted", "report", true, true), record("quoted", "unknown", true, true), record("test-lead", "requested", true, true),
  ]), { counts: { requested: 3, report: 1, review: 1, test: 1 }, open: 1, won: 1, hot: 3, reports: 1, downloads: 1 });
});
