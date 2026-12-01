import assert from "node:assert/strict";
import test from "node:test";
import { installerSummary, installerWorklist, type InstallerStage } from "../src/lib/installer-worklists";
import type { ContactRequest } from "../src/lib/dashboard-contact";

const record = (status: InstallerStage, request: ContactRequest, pdfGenerated = false, pdfDownloaded = false) =>
  ({ status, contact: { request }, leadScoreLabel: "Premium Lead", pdfGenerated, pdfDownloaded });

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
