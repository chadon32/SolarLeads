import assert from "node:assert/strict";
import test from "node:test";
import { INSTALLER_NOTE_LIMIT, planQuestionInsert, questionsFor, type VisitTopicId } from "../src/lib/site-visit-questions";
import { readInstallerBrief } from "../src/lib/installer-brief";

test("checklist handoff uses only published questions in checklist order and preserves custom text", () => {
  const roof = questionsFor(["roof"])[0][2];
  const bill = questionsFor(["bill"])[0][2];
  const own = "My garage is detached.  ";
  const result = planQuestionInsert(own, ["bill", "unknown" as VisitTopicId, "roof", "bill"]);
  assert.deepEqual(result, { note: own + "\n" + roof + "\n" + bill, missing: 2, overBy: 0 });
  assert.deepEqual(planQuestionInsert(result.note, ["bill", "roof"]), { note: result.note, missing: 0, overBy: 0 });
  assert.equal(planQuestionInsert(own + "\n", ["bill"]).note, own + "\n" + bill);
  const edited = roof.toUpperCase().replace(" ", "\n");
  assert.equal(planQuestionInsert(edited, ["roof"]).note, edited);
  const record = { quote_notes: "Home ownership: Own\nSolar timeline: ASAP\nHomeowner notes: " + result.note };
  assert.equal(readInstallerBrief({ ...record, installer_contact_consent: true })?.question, result.note);
  assert.equal(readInstallerBrief({ ...record, installer_contact_consent: false }), null);
});

test("note length includes separators; no destructive or partial insert if the full selection cannot fit", () => {
  const question = questionsFor(["bill"])[0][2];
  const full = "x".repeat(INSTALLER_NOTE_LIMIT - question.length - 1);
  assert.equal(planQuestionInsert(full, ["bill"]).note.length, INSTALLER_NOTE_LIMIT);
  assert.deepEqual(planQuestionInsert(full + "x", ["bill"]), { note: full + "x", missing: 1, overBy: 1 });
  assert.equal(planQuestionInsert(full, ["bill", "roof"]).note, full);
  assert.equal(planQuestionInsert("", []).note, "");
  assert.equal(planQuestionInsert("Only mine", []).note, "Only mine");
});
