import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument, PDFPage, type PDFPageDrawTextOptions } from "pdf-lib";
import { getReceiptReportLinks } from "../src/lib/receipt-report-links";
import { calculateSolarReadinessScore } from "../src/lib/solar-advisor";
import { installPdfFixture, makePdfLead, pdfFixtureRequest, PDF_TEST_ID } from "./helpers/pdf-fixture";

test("PDF download generates a protected, ten-page document offline", async () => {
  const fixture = installPdfFixture();
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    const response = await GET(pdfFixtureRequest());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/);
    assert.match(response.headers.get("content-disposition") ?? "", /^attachment;/);
    const pdf = await PDFDocument.load(await response.arrayBuffer());
    assert.equal(pdf.getPageCount(), 10);
    assert.match(pdf.getTitle() ?? "", /Solartelligence/i);
    assert.equal(fixture.updates.length, 1);
  } finally { fixture.restore(); }
});

test("the homeowner receipt downloads the signed report without dashboard access and cannot renew an expired link", async () => {
  const fixture = installPdfFixture();
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    const { buildReportViewerPath } = await import("../src/lib/report-access");
    for (const valid of [true, false]) {
      const expiresAt = Date.now() + (valid ? 60_000 : -60_000);
      const links = getReceiptReportLinks(buildReportViewerPath(PDF_TEST_ID, { expiresAt }));
      assert.ok(links);
      assert.equal(links.expiresAt, expiresAt);
      const response = await GET(new Request(new URL(links.download, "http://localhost")));
      if (!valid) {
        assert.ok([403, 410].includes(response.status));
        continue;
      }
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-disposition") ?? "", /^attachment;/);
      assert.equal((await PDFDocument.load(await response.arrayBuffer())).getPageCount(), 10);
    }
    assert.equal(fixture.updates.length, 1);
  } finally { fixture.restore(); }
});


test("current PDFs show stored pricing and bill assumptions; old PDFs never borrow a new rate", async () => {
  const drawText = PDFPage.prototype.drawText;
  for (const variant of ["current", "standard", "low-bill"]) {
    const fixture = installPdfFixture(makePdfLead(variant));
    const texts: string[] = [];
    PDFPage.prototype.drawText = function (text, options) {
      texts.push(text);
      return drawText.call(this, text, options);
    };
    try {
      const { GET } = await import("../src/app/api/report/pdf/route");
      assert.equal((await GET(pdfFixtureRequest())).status, 200);
      const content = texts.join(" ");
      assert.doesNotMatch(content, /export compensation, dealer/);
      if (variant === "standard") {
        assert.doesNotMatch(content, /Output by roof direction/);
        assert.doesNotMatch(content, /2026-12-18|0\.05554\/kWh|Check a cash quote|utility-only bill grows/);
        assert.match(content, /Payback recorded on the original estimate/);
        assert.match(content, /Simple payback at the estimated net cash cost 19\.2 yrs/);
      } else {
        assert.match(content, /0\.05554\/kWh exported/);
        assert.match(content, /Output by roof direction/);
        assert.match(content, /2,050 peak sun hours/);
        assert.match(content, /North/);
        assert.match(content, /South/);
        assert.match(content, /85% of modeled DC output/);
        assert.match(content, /\$2\.22\/W installed/);
        assert.match(content, /utility-only bill grows 3% per year/);
        assert.match(content, /Check a cash quote/);
        assert.match(content, /Power sent to the grid may earn less/);
        if (variant === "low-bill") {
          assert.match(content, /This estimate shows no bill savings/);
          assert.match(content, /No positive cash price/);
          assert.match(content, /No payback/);
          assert.match(content, /Total 20-year net loss \$16,872/);
        } else {
          assert.match(content, /\$200 to \$113 per month/);
          assert.match(content, /\$20,940 in net cash costs/);
          assert.match(content, /Total 20-year net savings \$4,068/);
        }
      }
    } finally { PDFPage.prototype.drawText = drawText; fixture.restore(); }
  }
});

test("PDF does not record a download when serialization fails", async () => {
  const fixture = installPdfFixture();
  const save = PDFDocument.prototype.save;
  PDFDocument.prototype.save = async () => { throw new Error("synthetic PDF failure"); };
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    const response = await GET(pdfFixtureRequest());
    assert.equal(response.status, 500);
    assert.equal(fixture.updates.length, 0);
  } finally { PDFDocument.prototype.save = save; fixture.restore(); }
});

test("PDF rejects invalid and unsigned report requests before lead access", async () => {
  const fixture = installPdfFixture();
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    assert.equal((await GET(new Request("http://localhost/api/report/pdf?leadId=bad&raw=1"))).status, 400);
    assert.equal((await GET(new Request(`http://localhost/api/report/pdf?leadId=${PDF_TEST_ID}&raw=1`))).status, 403);
    assert.equal(fixture.updates.length, 0);
  } finally { fixture.restore(); }
});

test("homeowners and street names keep supported accents in the actual PDF", async () => {
  const name = "Mar\u00eda de la Cruz and Jos\u00e9 O\u2019Neill";
  const address = "123 Calle Pe\u00f1a, Mesa, AZ 85201";
  const fixture = installPdfFixture({ ...makePdfLead("current"), name, address });
  const drawText = PDFPage.prototype.drawText;
  const texts: string[] = [];
  PDFPage.prototype.drawText = function (text, options) {
    texts.push(text);
    return drawText.call(this, text, options);
  };
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    const response = await GET(pdfFixtureRequest());
    assert.equal(response.status, 200);
    assert.ok(texts.join(" ").includes(name));
    assert.ok(texts.join(" ").includes(address));
    const pdf = await PDFDocument.load(await response.arrayBuffer());
    assert.ok(pdf.getTitle()?.includes(address));
  } finally { PDFPage.prototype.drawText = drawText; fixture.restore(); }
});

test("long PDF text stays on-page and sunlight uses saved hours, not specific yield", async () => {
  const fixture = installPdfFixture(makePdfLead("long"));
  const drawText = PDFPage.prototype.drawText;
  const runs: Array<{ text: string; options: PDFPageDrawTextOptions }> = [];
  PDFPage.prototype.drawText = function (text, options = {}) {
    runs.push({ text, options });
    return drawText.call(this, text, options);
  };
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    assert.equal((await GET(pdfFixtureRequest())).status, 200);
    assert.ok(runs.some(({ text }) => text.includes("2,050")), "Saved annual sunlight hours must appear");
    assert.ok(!runs.some(({ text }) => text.includes("1,700 modeled annual sunlight")), "kWh/kW is not sunlight hours");
    assert.ok(runs.map(({ text }) => text).join(" ").includes("Alexandra Example-Winterbottom and Christopher Example-Winterbottom"));
    for (const { text, options } of runs) {
      if (!options.font || !options.size || options.maxWidth) continue;
      const width = options.font.widthOfTextAtSize(text, options.size);
      assert.ok((options.x ?? 0) + width <= 584, `Text exceeds page margin: ${text}`);
      assert.ok((options.y ?? 0) >= 28, `Text below footer: ${text}`);
    }
  } finally { PDFPage.prototype.drawText = drawText; fixture.restore(); }
});

test("legacy report without snapshot remains downloadable without fabricated 3D", async () => {
  const fixture = installPdfFixture(makePdfLead("missing"));
  const drawText = PDFPage.prototype.drawText;
  const texts: string[] = [];
  PDFPage.prototype.drawText = function (text, options) {
    texts.push(text);
    return drawText.call(this, text, options);
  };
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    const response = await GET(pdfFixtureRequest());
    assert.equal(response.status, 200);
    assert.equal((await PDFDocument.load(await response.arrayBuffer())).getPageCount(), 10);
    assert.ok(texts.includes("Roof visual unavailable"));
    assert.ok(texts.includes("92/100"));
    assert.ok(texts.includes("Saved score only"));
    assert.ok(!texts.includes("0/100"));
    assert.ok(!texts.includes("SATELLITE ROOF CONTEXT"));
    assert.ok(texts.includes("Confirm the layout"));
    assert.ok(!texts.includes("LOW"), "Missing sunlight is not low sunlight");
    assert.ok(!texts.some((text) => text.includes("roof model supports")), "Do not invent model findings");
  } finally { PDFPage.prototype.drawText = drawText; fixture.restore(); }
});

test("a legacy PDF never treats missing readiness as a measured zero", async () => {
  for (const score of [null, 0]) {
    const record = makePdfLead("missing");
    Object.assign(record, { solar_suitability_score: score });
    const fixture = installPdfFixture(record);
    const drawText = PDFPage.prototype.drawText;
    const lines: string[] = [];
    PDFPage.prototype.drawText = function (text, options) {
      lines.push(text);
      return drawText.call(this, text, options);
    };
    try {
      const { GET } = await import("../src/app/api/report/pdf/route");
      assert.equal((await GET(pdfFixtureRequest())).status, 200);
      assert.equal(lines.includes("0/100"), score === 0);
      assert.equal(lines.includes("New analysis needed"), score === null);
      assert.doesNotMatch(lines.join(" "), /undefined\/100|NaN\/100/);
    } finally { PDFPage.prototype.drawText = drawText; fixture.restore(); }
  }
});

test("a PDF preserves zero savings, zero offset and a flat roof pitch", async () => {
  const lead = makePdfLead();
  lead.report_snapshot!.metrics.annualSavings = 0;
  lead.report_snapshot!.metrics.monthlySavings = 0;
  lead.report_snapshot!.metrics.coveragePct = 0;
  lead.report_snapshot!.metrics.avgPitchDeg = 0;
  const fixture = installPdfFixture(lead);
  const drawText = PDFPage.prototype.drawText;
  const texts: string[] = [];
  PDFPage.prototype.drawText = function (text, options) {
    texts.push(text);
    return drawText.call(this, text, options);
  };
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    assert.equal((await GET(pdfFixtureRequest())).status, 200);
    assert.match(texts.join(" "), /\$0 estimated annual savings from the saved bill input\./);
    assert.ok(texts.includes("Energy offset: 0%"));
    assert.ok(texts.includes("0 deg roof pitch"));
    assert.ok(!texts.includes("88%"), "Do not replace saved zero coverage with a positive fallback");
  } finally { PDFPage.prototype.drawText = drawText; fixture.restore(); }
});

test("legacy PDF energy offset uses the saved value before recalculating", async () => {
  for (const savedOffset of [80, 0]) {
    const lead = { ...makePdfLead(), report_snapshot: null, energy_offset_pct: savedOffset, roi_years: 12.3 };
    const fixture = installPdfFixture(lead);
    const drawText = PDFPage.prototype.drawText;
    const texts: string[] = [];
    PDFPage.prototype.drawText = function (text, options) {
      texts.push(text);
      return drawText.call(this, text, options);
    };
    try {
      const { GET } = await import("../src/app/api/report/pdf/route");
      assert.equal((await GET(pdfFixtureRequest())).status, 200);
      assert.ok(texts.includes(`Energy offset: ${savedOffset}%`));
      assert.ok(texts.includes("12.3 yrs"), "Use saved payback even when generic cost assumptions differ");
    } finally { PDFPage.prototype.drawText = drawText; fixture.restore(); }
  }
});

test("PDF lookup distinguishes missing records from a temporary outage", async () => {
  const fixture = installPdfFixture();
  const fixtureFetch = globalThis.fetch;
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    for (const expected of [404, 503]) {
      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init);
        if (new URL(request.url).pathname !== "/rest/v1/leads") return fixtureFetch(input, init);
        return expected === 404
          ? Response.json([])
          : Response.json({ message: "Temporary database outage" }, { status: 503 });
      };
      assert.equal((await GET(pdfFixtureRequest())).status, expected);
    }
  } finally { fixture.restore(); }
});

test("a database without the legacy payback column retries without dropping the saved snapshot", async () => {
  const fixture = installPdfFixture();
  const fixtureFetch = globalThis.fetch;
  const selects: string[][] = [];
  try {
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/rest/v1/leads") {
        const fields = (url.searchParams.get("select") ?? "").split(",").map(field => field.trim());
        selects.push(fields);
        if (fields.includes("roi_years")) {
          return Response.json({ message: "column leads.roi_years does not exist" }, { status: 400 });
        }
      }
      return fixtureFetch(input, init);
    };
    const { GET } = await import("../src/app/api/report/pdf/route");
    const response = await GET(pdfFixtureRequest());
    assert.equal(response.status, 200);
    assert.equal(selects.length, 2);
    assert.ok(selects[0].includes("roi_years"));
    assert.ok(!selects[1].includes("roi_years"));
    assert.ok(selects[1].includes("report_snapshot"));
    assert.equal((await PDFDocument.load(await response.arrayBuffer())).getPageCount(), 10);
    assert.equal(fixture.updates.length, 1);
  } finally { fixture.restore(); }
});

test("PDF readiness is recalculated from the selected system instead of legacy roof confidence", async () => {
  const lead = makePdfLead();
  const snapshot = lead.report_snapshot!;
  lead.panel_count = 2;
  lead.system_size_kw = 0.8;
  lead.annual_energy_kwh = 1_641;
  lead.annual_savings = 254;
  lead.monthly_savings = 21;
  lead.solar_suitability_score = 100;
  snapshot.panelCount = 2;
  snapshot.renderedPanelCount = 2;
  snapshot.solarReadinessScore = 100;
  snapshot.metrics = {
    ...snapshot.metrics,
    annualKwh: 1_641,
    annualSavings: 254,
    coveragePct: 11,
    monthlySavings: 21,
    panelCount: 2,
    systemKw: 0.8,
  };
  const expectedScore = calculateSolarReadinessScore({
    annualSunlightHours: snapshot.roofAnalysis.annualSunlightHours,
    coveragePct: 11,
    panelCount: 2,
    usablePctRoof: snapshot.metrics.usablePctRoof,
  });
  const expectedLabel =
    expectedScore >= 85
      ? "Strong Candidate"
      : expectedScore >= 65
        ? "Good Candidate"
        : expectedScore >= 45
          ? "Preliminary Estimate"
          : "Installer Verification Required";
  const fixture = installPdfFixture(lead);
  const drawText = PDFPage.prototype.drawText;
  const texts: string[] = [];
  PDFPage.prototype.drawText = function (text, options) {
    texts.push(text);
    return drawText.call(this, text, options);
  };
  try {
    const { GET } = await import("../src/app/api/report/pdf/route");
    assert.equal((await GET(pdfFixtureRequest())).status, 200);
    assert.ok(texts.includes(`${expectedScore}/100`));
    assert.ok(!texts.includes("100/100"));
    assert.ok(texts.includes(expectedLabel));
  } finally {
    PDFPage.prototype.drawText = drawText;
    fixture.restore();
  }
});
