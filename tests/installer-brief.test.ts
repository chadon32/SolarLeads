import assert from "node:assert/strict";
import test from "node:test";
import { readInstallerBrief } from "../src/lib/installer-brief";

const saved = "Home ownership: Own\r\nSolar timeline: ASAP\r\nHomeowner notes: Can we cover the AC?\r\nOnly downstairs.";

test("brief preserves the homeowner's multiline question and avoids duplicating generated headers", () => {
  assert.deepEqual(readInstallerBrief({ installer_contact_consent: true, quote_notes: saved }), {
    ownership: "Own", timeline: "ASAP", question: "Can we cover the AC?\nOnly downstairs.",
  });
});

test("structured values take precedence; missing values and header-only notes do not invent a question", () => {
  assert.deepEqual(readInstallerBrief({ installer_contact_consent: true, owns_home: " rent ",
    solar_timeline: "Just researching", quote_notes: "Home ownership: Own\nSolar timeline: ASAP" }), {
    ownership: "Rent", timeline: "Just researching", question: null,
  });
  assert.equal(readInstallerBrief({ installer_contact_consent: true, solar_timeline: "Unknown" }), null);
});

test("plain notes from older clients are readable but are never forwarded without explicit consent", () => {
  assert.deepEqual(readInstallerBrief({ installer_contact_consent: true, quote_notes: "Does the garage work?" }), {
    timeline: null, ownership: null, question: "Does the garage work?",
  });
  for (const consent of [false, null, undefined]) {
    assert.equal(readInstallerBrief({ installer_contact_consent: consent, owns_home: "Own", quote_notes: saved }), null);
  }
});
