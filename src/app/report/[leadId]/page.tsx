import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { SavedLoanOffer } from "@/components/saved-loan-offer";
import { formatDisplayAddress } from "@/lib/address-format";
import { APP_NAME } from "@/lib/brand";
import {
  DASHBOARD_SESSION_COOKIE,
  verifyDashboardSessionCookie,
} from "@/lib/dashboard-auth";
import {
  buildRawReportPdfPath,
  verifyReportSignature,
} from "@/lib/report-access";
import { ReportProposalReview } from "@/components/report-proposal-review";
import { buildSavedReportSummary, formatSavedReportValue, savedEstimateDetails, type SavedSummarySnapshot } from "@/lib/report-summary";
import { getSolarReadinessLabel } from "@/lib/solar-advisor";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

type ReportViewerPageProps = {
  params: Promise<{
    leadId: string;
  }>;
  searchParams?: Promise<{
    exp?: string;
    token?: string;
  }>;
};

type ReportLead = {
  address: string | null;
  annual_energy_kwh?: number | null;
  annual_savings?: number | null;
  energy_offset_pct?: number | null;
  estimated_savings?: number | null;
  id: string;
  name: string | null;
  panel_count?: number | null;
  roi_years?: number | null;
  solar_suitability_score?: number | null;
  system_size_kw?: number | null;
  snapshot_metrics?: SavedSummarySnapshot["metrics"];
  snapshot_panel_count?: string | null;
  snapshot_bill?: number | null;
  snapshot_basis?: unknown;
  snapshot_readiness?: string | null;
};

export const metadata: Metadata = {
  title: { absolute: `Solar Report | ${APP_NAME}` },
  description: "View and download a homeowner solar report.",
  robots: { index: false, follow: false },
};

export default async function ReportViewerPage({
  params,
  searchParams,
}: ReportViewerPageProps) {
  const { leadId } = await params;
  const query = await searchParams;
  const cookieStore = await cookies();
  const access = verifyReportPageAccess(
    leadId,
    query,
    cookieStore.get(DASHBOARD_SESSION_COOKIE)?.value
  );

  if (!access.ok) {
    return (
      <ReportShell>
        <ReportUnavailable
          body={access.body}
          title={access.title}
        />
      </ReportShell>
    );
  }

  let lead: ReportLead | null;
  try {
    lead = await getLead(leadId);
  } catch {
    return (
      <ReportShell>
        <ReportUnavailable title="Your report is temporarily unavailable" body="Please try this report link again in a few minutes." />
      </ReportShell>
    );
  }
  const publicExpiry = toFiniteOptionalNumber(query?.exp);
  const rawPdfPath = access.dashboardAccess
    ? buildDashboardPdfPath(leadId)
    : buildRawReportPdfPath(leadId, { expiresAt: publicExpiry ?? undefined });
  const downloadPdfPath = access.dashboardAccess
    ? buildDashboardPdfPath(leadId, true)
    : buildRawReportPdfPath(leadId, {
        download: true,
        expiresAt: publicExpiry ?? undefined,
      });

  if (!lead) {
    return (
      <ReportShell>
        <section className="rounded-card border border-white/10 bg-white/[0.055] p-6 text-center backdrop-blur-xl">
          <p className="text-xs font-semibold text-sky-300">
            Report unavailable
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            We could not find this report.
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-400">
            The report may have been removed or the lead ID is incorrect.
          </p>
          <Link
            href={access.dashboardAccess ? "/dashboard" : "/"}
            className="btn btn-primary mt-6 px-5 py-3"
          >
            Back to {access.dashboardAccess ? "dashboard" : APP_NAME}
          </Link>
        </section>
      </ReportShell>
    );
  }

  const snapshot = {
    panelCount: lead.snapshot_panel_count,
    metrics: lead.snapshot_metrics,
    monthlyBill: lead.snapshot_bill,
    estimateBasis: lead.snapshot_basis,
  };
  const details = savedEstimateDetails(snapshot);
  const { annualKwh, annualSavings, systemSizeKw, panelCount, roiYears, energyOffset } =
    buildSavedReportSummary(lead, snapshot);
  const solarReadinessScore = firstFiniteOptionalNumber(
    lead.snapshot_readiness,
    lead.solar_suitability_score
  );
  const solarReadinessLabel = getSolarReadinessLabel(solarReadinessScore ?? 0);

  return (
    <ReportShell>
      <header className="flex flex-col justify-between gap-4 rounded-card border border-white/10 bg-white/[0.055] px-5 py-4 backdrop-blur-xl lg:flex-row lg:items-center">
        <div>
          <p className="text-xs font-semibold text-sky-300">
            {APP_NAME}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            Solar report for {lead.name || "homeowner"}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
            {formatDisplayAddress(lead.address || "Address unavailable")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {access.dashboardAccess ? (
            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-white/[0.1]"
            >
              Back to dashboard
            </Link>
          ) : null}
          <a
            href={rawPdfPath}
            className="inline-flex items-center justify-center rounded-full border border-sky-200/20 bg-sky-300/10 px-4 py-2.5 text-sm font-semibold text-sky-100 transition hover:bg-sky-300/16"
          >
            Open PDF file
          </a>
          <a
            href={downloadPdfPath}
            className="btn btn-primary px-4 py-2.5"
          >
            Download PDF file
          </a>
        </div>
      </header>

      <section className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <article className="rounded-card border border-white/10 bg-white/[0.055] p-5 backdrop-blur-xl">
          <div className="flex flex-col justify-between gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-start">
            <div>
              <p className="text-xs font-semibold text-sky-300">
                Report summary
              </p>
              <h2 className="mt-2 text-2xl font-semibold">Preliminary solar estimate</h2>
            </div>
            <span className="rounded-full border border-amber-200/20 bg-amber-300/10 px-3 py-1 text-xs font-semibold text-amber-100">
              Installer verification required
            </span>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Metric label="Annual bill savings" value={formatSavedReportValue(annualSavings, "money")} source="Modeled" />
            <Metric label="System size" value={formatSavedReportValue(systemSizeKw, "kw")} source="Modeled" />
            <Metric label="Panel count" value={formatSavedReportValue(panelCount, "panels")} source="Saved layout" />
            <Metric label="Saved payback estimate" value={annualSavings === 0 && details ? "No payback" : formatSavedReportValue(roiYears, "years")} source="Modeled" />
            <Metric label="Electricity use covered by solar" value={formatSavedReportValue(energyOffset, "percent")} source="Modeled" />
            <Metric
              label="Solar Readiness Score"
              value={
                solarReadinessScore !== null
                  ? `${Math.round(solarReadinessScore)}/100 - ${solarReadinessLabel}`
                  : "Preliminary Estimate"
              }
              source="Estimated"
            />
          </div>
          {details ? (
            <section className="mt-4 rounded-control border border-ridge bg-night/50 p-4" aria-label="Your electricity estimate">
              <h3 className="text-lg font-semibold text-ink">
                {formatSavedReportValue(details.bill, "money")} to {formatSavedReportValue(details.remaining, "money")} a month
              </h3>
              <p className="mt-1 text-sm leading-6 text-ink-muted">
                Estimated first-year electric bill before solar payments, based on {details.annualKwh.toLocaleString("en-US")} kWh
                of usable solar electricity per year.
              </p>
              <h3 className="mt-4 font-semibold text-ink">Check a cash quote</h3>
              <p className="mt-1 text-sm leading-6 text-ink-muted">{details.quoteCheck}</p>
              <p className="mt-1 text-xs leading-5 text-ink-muted">
                Assumes flat yearly savings. Excludes financing, equipment degradation, maintenance, replacements and discounting.
              </p>
              <details className="mt-2 text-sm leading-6 text-ink-muted">
                <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-sky-200">Assumptions saved with this report</summary>
                <p>{details.conversion}. {details.consumption}.</p>
                <p className="mt-2">Electricity: {details.rates}. Your actual utility plan may differ.</p>
                <p className="mt-2">The utility-only bill grows {details.escalation} per year in this example, not as a prediction.</p>
                <p className="mt-2">Cash estimate: {details.price}. Arizona market reference dated {details.marketDate}, not an installer quote.</p>
              </details>
              {annualSavings !== null && panelCount !== null && panelCount > 0 && systemSizeKw !== null && systemSizeKw > 0 && (
                <SavedLoanOffer key={lead.id} annualSavings={annualSavings}
                  layout={`${panelCount} ${panelCount === 1 ? "panel" : "panels"}, ${systemSizeKw} kW`} />
              )}
            </section>
          ) : null}
        </article>

        <article className="rounded-card border border-white/10 bg-slate-950/50 p-5">
          <p className="text-xs font-semibold text-sky-300">
            PDF actions
          </p>
          <h2 className="mt-2 text-2xl font-semibold">Open or save your full report</h2>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            This report is a preliminary estimate, not an installer quote. Save a copy for your records or use the worksheet below to compare a written proposal.
          </p>
          <p className="mt-3 rounded-card border border-amber-200/15 bg-amber-300/10 px-4 py-3 text-xs leading-5 text-amber-100">
            If the PDF file opens as a blank screen in the in-app browser, open this page in Chrome, Edge, or Safari to save the PDF. The report summary on this page is still available immediately.
          </p>
          <div className="mt-5 grid gap-3">
            <a
              href={rawPdfPath}
              className="inline-flex items-center justify-center rounded-full border border-white/10 bg-white/[0.06] px-4 py-3 text-sm font-semibold text-ink transition hover:bg-white/[0.1]"
            >
              Open PDF file
            </a>
            <a
              href={downloadPdfPath}
              className="btn btn-primary px-4 py-3"
            >
              Download PDF file
            </a>
          </div>
        </article>
      </section>
      <ReportProposalReview key={lead.id} baseline={{ panelCount, systemSizeKw, annualKwh }} />
    </ReportShell>
  );
}

function verifyReportPageAccess(
  leadId: string,
  query?: {
    exp?: string;
    token?: string;
  },
  dashboardSessionCookie?: string
):
  | { ok: true; dashboardAccess?: boolean }
  | { ok: false; title: string; body: string } {
  const dashboardSessionAuth = verifyDashboardSessionCookie(dashboardSessionCookie);

  if (dashboardSessionAuth.ok) {
    return { ok: true, dashboardAccess: true };
  }

  const signature = verifyReportSignature(
    leadId,
    query?.exp ?? null,
    query?.token ?? null
  );

  if (signature.ok) {
    return { ok: true };
  }

  if (signature.missingSecret) {
    return {
      ok: false,
      title: "Report links are not configured.",
      body: `Please contact ${APP_NAME} for a fresh report link.`,
    };
  }

  if (signature.expired) {
    return {
      ok: false,
      title: "This report link has expired.",
      body: "For homeowner privacy, report links expire. Please request a fresh report link.",
    };
  }

  return {
    ok: false,
    title: "This report link is invalid.",
    body: "For homeowner privacy, reports require a signed link or dashboard access.",
  };
}

function buildDashboardPdfPath(
  leadId: string,
  download = false
) {
  const params = new URLSearchParams({
    leadId,
    raw: "1",
  });

  if (download) {
    params.set("download", "1");
  }

  return `/api/report/pdf?${params.toString()}`;
}

function ReportUnavailable({
  body,
  title,
}: {
  body: string;
  title: string;
}) {
  return (
    <section className="rounded-card border border-white/10 bg-white/[0.055] p-6 text-center backdrop-blur-xl">
      <p className="text-xs font-semibold text-sky-300">
        Report unavailable
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-400">
        {body}
      </p>
      <Link
        href="/"
        className="btn btn-primary mt-6 px-5 py-3"
      >
        Back to {APP_NAME}
      </Link>
    </section>
  );
}

async function getLead(leadId: string) {
  if (!isUuid(leadId)) {
    return null;
  }

  const supabase = getSupabaseAdminClient();
  const selects = [
    "id, name, address, estimated_savings, panel_count, system_size_kw, annual_savings, annual_energy_kwh, roi_years, energy_offset_pct, solar_suitability_score, snapshot_metrics:report_snapshot->metrics, snapshot_panel_count:report_snapshot->>panelCount, snapshot_readiness:report_snapshot->>solarReadinessScore, snapshot_basis:report_snapshot->estimateBasis, snapshot_bill:report_snapshot->monthlyBill",
    "id, name, address, estimated_savings, panel_count, system_size_kw, annual_savings, annual_energy_kwh, roi_years, energy_offset_pct, solar_suitability_score",
    "id, name, address, estimated_savings, panel_count, system_size_kw, annual_savings, annual_energy_kwh",
    "id, name, address, estimated_savings",
  ];

  for (const select of selects) {
    const { data, error } = (await supabase
      .from("leads")
      .select(select)
      .eq("id", leadId)
      .maybeSingle()) as { data: ReportLead | null; error: { message: string } | null };

    if (data) {
      return data;
    }

    if (!error) return null;
    if (!shouldRetryLegacySelect(error.message)) break;
  }

  throw new Error("Saved report lookup unavailable");
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

function shouldRetryLegacySelect(message: string) {
  return (
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("Could not find")
  );
}

function ReportShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(124,203,230,0.18),_transparent_34%),linear-gradient(180deg,#05070d_0%,#07111d_68%,#06070b_100%)] px-4 py-5 text-ink sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-4">{children}</div>
    </main>
  );
}

function Metric({
  label,
  source,
  value,
}: {
  label: string;
  source: string;
  value: string;
}) {
  return (
    <div className="rounded-card border border-white/10 bg-slate-950/48 p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold text-slate-500">
          {label}
        </p>
        <span className="rounded-full border border-sky-200/15 bg-sky-300/10 px-2 py-1 text-xs font-bold text-sky-100">
          {source}
        </span>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
    </div>
  );
}

function firstFiniteOptionalNumber(...values: unknown[]) {
  for (const value of values) {
    const parsed = toFiniteOptionalNumber(value);

    if (parsed !== null && parsed >= 0) {
      return parsed;
    }
  }

  return null;
}

function toFiniteOptionalNumber(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
