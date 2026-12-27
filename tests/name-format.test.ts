import assert from "node:assert/strict";
import test from "node:test";
import { formatName } from "../src/lib/name-format";

test("entered names keep their casing and normalize composed accents", () => {
  assert.equal(formatName("  Ana de la Cruz and Jose\u0301 McNeil  "), "Ana de la Cruz and Jos\u00e9 McNeil");
  assert.equal(formatName("e.e. James"), "e.e. James");
  assert.equal(formatName(undefined), "");
  assert.equal(formatName("   "), "");
});

test("lowercase names can still be formatted without splitting at accents", () => {
  assert.equal(formatName("jos\u00e9 ru\u00edz"), "Jos\u00e9 Ru\u00edz");
  assert.equal(formatName("mar\u00eda de la cruz and jan o\u2019neill"), "Mar\u00eda de la Cruz and Jan O\u2019Neill");
  assert.equal(formatName("jean-paul o'neil"), "Jean-Paul O'Neil");
});
