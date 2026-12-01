import assert from "node:assert/strict";
import test from "node:test";
import { readReportDelivery, retryableReportDelivery } from "../src/lib/report-delivery-queue";

test("report delivery requires explicit evidence of non-delivery before a retry", () => {
  for (const [recorded, expected] of Object.entries({
    homeowner_email_failed: "failed", homeowner_email_skipped: "skipped",
    homeowner_email_sending: "sending", homeowner_email_needs_review: "review",
    homeowner_email_sent: "accepted", homeowner_email_bounced_or_other: "unknown",
  })) {
    assert.equal(readReportDelivery(recorded, null), expected);
    assert.equal(retryableReportDelivery(readReportDelivery(recorded, null)), ["failed", "skipped"].includes(expected));
    assert.equal(readReportDelivery(recorded, "2026-05-01T12:00:00.000Z"), "accepted");
  }
  for (const at of [undefined, "not a timestamp", "", 123]) assert.equal(readReportDelivery("homeowner_email_failed", at), "unknown");
  assert.equal(readReportDelivery(null, null), "unknown");
});
