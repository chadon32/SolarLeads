import assert from "node:assert/strict";
import test from "node:test";
import { firstResponseRequests } from "../src/lib/first-response";
import { publicEstimateInvite } from "../src/lib/public-estimate-invite";
import type { ContactRequest } from "../src/lib/dashboard-contact";
import { normalizeLeadStatus, type LeadStatus } from "../src/lib/lead-status";

const lead = (id: string, day: string, status: LeadStatus = "new", request: ContactRequest = "requested") =>
  ({ id, createdAt: day, status, contact: { request } });

test("New and Quote Requested require opt-in; order is stable, oldest first, without altering pipeline order", () => {
  const leads = [lead("c", "unknown"), lead("b", "2026-11-20"), lead("a", "2026-11-20"), lead("d", "2026-11-12"),
    lead("report", "2026-01-01", "new", "report"), lead("legacy", "2026-01-01", "new", "unknown"),
    lead("from-opt-in", "2026-11-13", normalizeLeadStatus("Quote Requested")!),
    lead("not-consent", "2026-01-01", "quoted", "unknown"),
    ...(["contacted", "closed-won", "closed-lost", "test-lead"] as const).map(stage => lead(stage, "2026-01-01", stage))];
  assert.deepEqual(firstResponseRequests(leads).map(x => x.id), ["d", "from-opt-in", "a", "b", "c"]);
  assert.equal(leads[0].id, "c");
  assert.deepEqual(firstResponseRequests([]), []);
});

test("the invite only carries a public referral code, never receipt or property information", () => {
  const page = "https://example.test/report/private?address=home&token=secret#private";
  assert.equal(publicEstimateInvite(page, "qa-12_3"), "https://example.test/?ref=QA-12_3");
  for (const invalid of [undefined, null, {}, "123 Home St", "abc&token=other", "user@example.test"]) {
    assert.equal(publicEstimateInvite(page, invalid), "https://example.test/");
  }
});
