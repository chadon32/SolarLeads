import assert from "node:assert/strict";
import test from "node:test";
import { matchesReportReference, reportHelpDraft, reportReference } from "../src/lib/report-reference";

const id = "b6eae91d-1000-4000-8000-000000000002";

test("the printed ID and full record ID can both be looked up without treating partial IDs as matches", () => {
  assert.equal(reportReference(id), "B6EAE91D");
  for (const q of ["b6eae91d", "Report B6EAE91D", " Report ID: B6EAE91D ", id.toUpperCase()])
    assert.equal(matchesReportReference(id, q), true, q);
  for (const q of ["b6ea", "Report ID: ", id + "x", "b6eae91d-2000-4000-8000-000000000002"])
    assert.equal(matchesReportReference(id, q), false, q);
  assert.equal(matchesReportReference(id.replace("1000", "2000"), "b6eae91d"), true);
});

test("only a short validated reference can enter the mail draft", () => {
  const draft = reportHelpDraft(id);
  const url = new URL(draft.href);
  assert.equal(url.pathname, "reports@solartelligence.com");
  assert.equal(url.searchParams.get("body"), draft.body);
  assert.match(draft.body, /Report ID: B6EAE91D$/);
  assert.doesNotMatch(decodeURIComponent(draft.href), /1000-4000/);
  for (const invalid of ["person@example.test", "12 Main Street", "deadbeef\r\nBcc: other", "/report/" + id + "?token=private"]) {
    assert.equal(reportReference(invalid), null);
    assert.deepEqual(reportHelpDraft(invalid), reportHelpDraft(null));
  }
});
