import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { qaAppPort, qaFixturePort } from "./dashboard-qa-ports.mjs";

// Local-only REST adapter. The preview never points at a production database.
const testBuild = process.argv.includes("--qa-build");
const fixturePort = testBuild ? qaFixturePort : 3201;
const appPort = testBuild ? qaAppPort : 3101;
const token = "dashboard-workspace-local-qa";
const now = Date.now();
const stages = [
  "New",
  "Contacted",
  "Quote Requested",
  "Closed Won",
  "Closed Lost",
  "Test Lead",
];
let leads = Array.from({ length: 64 }, (_, index) => {
  const createdAt = new Date(now - (index % 28) * 86_400_000).toISOString();
  return {
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    name: `QA Homeowner ${String(index + 1).padStart(2, "0")}`,
    email: `qa-${index + 1}@example.test`,
    notification_status: ["homeowner_email_sent", "homeowner_email_failed", "homeowner_email_needs_review", "homeowner_email_sending", "homeowner_email_skipped", "homeowner_email_failed"][index] ?? null,
    email_sent_at: index === 0 ? createdAt : null,
    phone: [3, 24, 36, 48].includes(index) ? "(202) 555-0147" : "",
    installer_contact_consent: [true, false, null][index % 3],
    preferred_contact_method: index % 2 === 0 && ![24, 36, 48].includes(index) ? "Email" : "Phone",
    best_time_to_contact: [3, 24].includes(index) ? "Weekend" : index === 48 ? "Morning" : null,
    next_follow_up_at: index === 18 ? new Date(now - 7200000).toISOString() : null,
    solar_timeline: index === 3 ? "1-3 months" : null,
    owns_home: index === 3 ? "Own" : null,
    quote_notes: ({
      1: "Private report-only QA note",
      2: "Private unknown-preference QA note",
      3: "Can my detached garage support panels?",
      5: "Private test-record QA note",
      6: "Do the savings include the west roof?",
      12: "Home ownership: Own\nSolar timeline: ASAP",
      18: "Home ownership: Own\nSolar timeline: 3-6 months\nHomeowner notes: Can I move the panels off the patio?",
    } as Record<number, string>)[index] ?? null,
    quote_requested: index === 6 || index % 3 === 2,
    address: `${index + 1} QA Test Way, Mesa, AZ 85201`,
    status: index === 6 ? "Quote Requested" : stages[index % stages.length],
    created_at: createdAt,
    updated_at: createdAt,
    monthly_bill: 180 + index * 3,
    annual_savings: index % 11 === 0 ? null : 1600 + index * 50,
    estimated_savings: null,
    panel_count: 20 + (index % 10),
    system_size_kw: 8 + (index % 4),
    annual_energy_kwh: 15000,
    roi_years: 8,
    selected_panel_brand: ["Qcells", "REC", "Panasonic"][index % 3],
    selected_panel_model: "QA sample module",
    selected_panel_watts: 400,
    system_cost_before_incentives:
      index % 11 === 0 ? null : 22000 + index * 400,
    lead_score: 60 + (index % 40),
    lead_score_label: "Qualified Lead",
    energy_offset_pct: 80,
    pdf_generated: true,
    utility_bill_uploaded: index % 3 === 0,
    utility_bill_file_path: null,
    referred_by: index % 4 === 0 ? "QA-REFERRAL" : null,
    referral_code: null,
    report_snapshot: {
      version: 3,
      createdAt,
      monthlyBill: 200,
      // Deliberately different from today's rates: first receipt is stamped, others are legacy.
      estimateBasis: index === 0 ? {
        acFactor: 0.83, directShare: 2 / 3, fixed: 12, retail: 0.18, exportRate: 0.04,
        utilityEscalation: 0.02, installedCostPerWatt: 2, batteryCost: 0, marketDate: "2026-02-01",
      } : undefined,
      roofAnalysis: { carbonOffsetFactorKgPerMwh: 400 },
      metrics: {
        annualKwh: 15000,
        annualSavings: 2000,
        coveragePct: 80,
        panelCount: 20,
        paybackYears: 8,
        systemKw: 8,
      },
    },
  };
}).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
const followUps = leads.slice(0, 12).map((lead, index) => ({
  id: `00000000-0000-4000-8001-${String(index + 1).padStart(12, "0")}`,
  lead_id: lead.id,
  step_order: 1,
  channel: "email",
  title: "QA report follow-up",
  body: "Synthetic preview message. No real email is sent by this preview.",
  scheduled_for: new Date(now + (index === 2 ? -1 : index) * 3_600_000).toISOString(),
  status: ["failed", "needs_review", "queued", "sent"][index % 4],
  attempts: 0,
  processed_at: null,
  delivery_message: index % 4 === 0 ? "QA fixture delivery failure" : null,
}));

const fixtureServer = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://127.0.0.1:${fixturePort}`);
  response.setHeader("Content-Type", "application/json");
  if (url.pathname === "/rest/v1/rpc/enforce_request_rate_limit") {
    response.end(JSON.stringify([{ allowed: true, current_count: 1 }]));
    return;
  }
  if (url.pathname === "/rest/v1/leads") {
    const id = url.searchParams.get("id")?.replace(/^eq\./, "");
    if (!id && (request.method === "DELETE" || request.method === "PATCH")) {
      response.statusCode = 400;
      response.end(JSON.stringify({ message: "A single fixture lead ID is required." }));
      return;
    }
    const expectedUpdatedAt = url.searchParams.get("updated_at")?.replace(/^eq\./, "");
    const expectedReminder = url.searchParams.get("next_follow_up_at");
    const allowedStages = url.searchParams.get("status")?.match(/^in\.\((.*)\)$/)?.[1].replaceAll('"', "").split(",");
    const matching = leads.filter((lead) =>
      (!id || lead.id === id) && (!expectedUpdatedAt || lead.updated_at === expectedUpdatedAt)
      && (!url.searchParams.has("installer_contact_consent") || lead.installer_contact_consent === true)
      && (!allowedStages || allowedStages.includes(lead.status))
      && (!expectedReminder || (expectedReminder === "is.null" ? lead.next_follow_up_at === null : lead.next_follow_up_at === expectedReminder.slice(3))),
    );
    let body = "";
    for await (const chunk of request) body += chunk;
    if (request.method === "PATCH") {
      const patch = JSON.parse(body || "{}");
      for (const lead of matching)
        Object.assign(lead, patch, { updated_at: new Date().toISOString() });
    }
    if (request.method === "DELETE")
      leads = leads.filter((lead) => !matching.includes(lead));
    const total = matching.length;
    const limit = Number(url.searchParams.get("limit") ?? total);
    response.setHeader(
      "Content-Range",
      total ? `0-${Math.min(total, limit) - 1}/${total}` : "*/0",
    );
    const projected = matching.slice(0, limit).map((lead) => {
      if (url.searchParams.get("select")?.includes("snapshot_readiness:")) {
        const { report_snapshot, ...record } = lead;
        const selection = url.searchParams.get("select") ?? "";
        return {
          ...record, snapshot_metrics: report_snapshot.metrics, snapshot_panel_count: null, snapshot_readiness: null,
          ...(selection.includes("snapshot_basis:report_snapshot->estimateBasis") ? { snapshot_basis: report_snapshot.estimateBasis } : {}),
          ...(selection.includes("snapshot_bill:report_snapshot->monthlyBill") ? { snapshot_bill: report_snapshot.monthlyBill } : {}),
        };
      }
      if (!url.searchParams.get("select")?.includes("snapshot_version:")) {
        const columns = url.searchParams.get("select")?.split(",").map(col => col.trim());
        if (columns?.every(col => /^[a-z_]+$/.test(col)))
          return Object.fromEntries(Object.entries(lead).filter(([key]) => columns.includes(key)));
        return lead;
      }
      const { report_snapshot: snapshot, notification_status, email_sent_at, installer_contact_consent, preferred_contact_method, best_time_to_contact, solar_timeline, owns_home, quote_notes, next_follow_up_at, ...record } = lead;
      const columns = url.searchParams.get("select")?.split(",").map(col => col.trim()) ?? [];
      return {
        ...record,
        ...(columns.includes("notification_status") ? { notification_status } : {}),
        ...(columns.includes("email_sent_at") ? { email_sent_at } : {}),
        ...(columns.includes("installer_contact_consent") ? { installer_contact_consent } : {}),
        ...(columns.includes("preferred_contact_method") ? { preferred_contact_method } : {}),
        ...(columns.includes("best_time_to_contact") ? { best_time_to_contact } : {}),
        ...(columns.includes("solar_timeline") ? { solar_timeline } : {}),
        ...(columns.includes("owns_home") ? { owns_home } : {}),
        ...(columns.includes("quote_notes") ? { quote_notes } : {}),
        ...(columns.includes("next_follow_up_at") ? { next_follow_up_at } : {}),
        snapshot_version: snapshot.version,
        snapshot_created_at: snapshot.createdAt,
        snapshot_bill: snapshot.monthlyBill,
        snapshot_metrics: snapshot.metrics,
        snapshot_carbon: snapshot.roofAnalysis.carbonOffsetFactorKgPerMwh,
      };
    });
    response.end(
      JSON.stringify(
        request.headers.accept?.includes("vnd.pgrst.object")
          ? (projected[0] ?? null)
          : projected,
      ),
    );
    return;
  }
  if (url.pathname === "/rest/v1/lead_followups") {
    response.setHeader(
      "Content-Range",
      `0-${followUps.length - 1}/${followUps.length}`,
    );
    response.end(JSON.stringify(followUps));
    return;
  }
  response.statusCode = 404;
  response.end(
    JSON.stringify({ message: "Unsupported local fixture operation" }),
  );
});
async function start() {
  fixtureServer.listen(fixturePort, "127.0.0.1");
  await once(fixtureServer, "listening");
  console.log(`Synthetic dashboard: ${testBuild ? "https" : "http"}://localhost:${appPort}/dashboard`);
  console.log(`Local fixture token: ${token}`);
  const child = spawn(
    testBuild ? process.execPath : process.platform === "win32" ? "npm.cmd" : "npm",
    testBuild
      ? ["scripts/dashboard-qa-https.mjs"]
      : ["run", "dev", "--", "--port", String(appPort)],
    {
      stdio: "inherit",
      shell: !testBuild && process.platform === "win32",
      env: {
        ...process.env,
        ...(testBuild ? { NODE_ENV: "production" } : {}),
        SUPABASE_URL: `http://127.0.0.1:${fixturePort}`,
        SUPABASE_SERVICE_ROLE_KEY: "synthetic-local-fixture-key",
        DASHBOARD_ACCESS_TOKEN: token,
        REPORT_SIGNING_SECRET: "synthetic-preview-report-signing-secret-only",
        UTILITY_BILL_UPLOAD_SECRET: "synthetic-preview-upload-signing-secret-only",
        RATE_LIMIT_SECRET: "synthetic-preview-rate-limit-secret-only",
        DISABLE_EMAIL_SENDING: "true",
        DISABLE_SOLAR_API_CALLS: "true",
        RESEND_API_KEY: "",
        SENDGRID_API_KEY: "",
        TWILIO_AUTH_TOKEN: "",
        FOURFOLD_ATTRIBUTION_ENDPOINT: "",
        FOURFOLD_ATTRIBUTION_SECRET: "",
        GOOGLE_MAPS_API_KEY: "",
        GOOGLE_PLACES_API_KEY: "",
        ANTHROPIC_API_KEY: "",
        NEXT_PUBLIC_GA_MEASUREMENT_ID: "",
        NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: "",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
        TURNSTILE_SECRET_KEY: "",
      },
    },
  );
  const close = () => {
    child.kill();
    fixtureServer.close();
  };
  process.on("SIGINT", close);
  process.on("SIGTERM", close);
  child.on("exit", (code) => {
    if (code) process.exitCode = code;
    fixtureServer.close();
  });
}
void start().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Preview could not start.",
  );
  fixtureServer.close();
  process.exitCode = 1;
});
