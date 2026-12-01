import assert from "node:assert/strict";
import test from "node:test";
import { getReceiptReportLinks } from "../src/lib/receipt-report-links";

const id = "00000000-0000-4000-8000-000000000001";
const credentials = `exp=4102444800000&token=${"a".repeat(64)}`;

test("viewer and legacy PDF receipts reuse only the supplied report credentials on this app", () => {
  const expected = { reference: "00000000", viewer: `/report/${id}?${credentials}`, expiresAt: 4102444800000,
    download: `/api/report/pdf?leadId=${id}&raw=1&download=1&${credentials}` };
  for (const url of [expected.viewer, "https://old-host.example" + expected.viewer + "&extra=discard",
    `/api/report/pdf?leadId=${id}&${credentials}`]) assert.deepEqual(getReceiptReportLinks(url), expected);
});

test("absent, malformed, ambiguous and unrelated receipt links offer no download", () => {
  for (const value of [null, 12, "", "/report/" + id, `/other/${id}?${credentials}`,
    `/report/bad?${credentials}`, `/report/${id}?${credentials}&exp=1`,
    `/report/${id}?${credentials}&token=b`, `/report/${id}?exp=not-a-number&token=a`,
    `/report/${id}?exp=123&token=short`]) assert.equal(getReceiptReportLinks(value), null);
});
