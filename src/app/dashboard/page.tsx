import type { Metadata } from "next";
import "@/components/dashboard-workspace.css";
import { cookies } from "next/headers";
import {
  DashboardCrm,
  type DashboardCrmFollowUp,
  type DashboardCrmLead,
  type DashboardLeadStatus,
} from "@/components/dashboard-crm";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/brand";
import {
  calculateLeadScore,
  normalizeLeadScoreLabel,
} from "@/lib/lead-scoring";
import {
  averageKnown,
  DASHBOARD_SNAPSHOT_SELECT,
  boundedNumberOrNull,
  finiteNumberOrNull,
  getDashboardDataQuality,
  inferLegacyLeadStatus,
  nonNegativeNumberOrNull,
  positiveIntegerOrNull,
  positiveNumberOrNull,
  readDashboardSnapshot,
  sumKnown,
} from "@/lib/dashboard-data";
import {
  DASHBOARD_SESSION_COOKIE,
  getDashboardAccessToken,
  verifyDashboardSessionCookie,
} from "@/lib/dashboard-auth";
import { formatName } from "@/lib/name-format";
import { readInstallerBrief } from "@/lib/installer-brief";
import { DASHBOARD_CONTACT_COLUMNS, readDashboardContact, withDashboardContactColumns } from "@/lib/dashboard-contact";
import { readReportDelivery } from "@/lib/report-delivery-queue";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { buildReportPdfPath } from "@/lib/report-access";
import {
  DASHBOARD_RECORD_LIMIT,
  normalizeDashboardView,
} from "@/lib/dashboard-analytics";

export const metadata: Metadata = {
  title: {
    absolute: `Lead Dashboard | ${APP_NAME}`,
  },
  description: "Manage solar leads, download reports, and track your pipeline.",
  openGraph: {
    title: `Lead Dashboard | ${APP_NAME}`,
    description:
      "Manage solar leads, download reports, and track your pipeline.",
  },
  twitter: {
    title: `Lead Dashboard | ${APP_NAME}`,
    description:
      "Manage solar leads, download reports, and track your pipeline.",
  },
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

type DashboardLead = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  address: string;
  monthly_bill: number | null;
  estimated_savings: number | null;
  panel_count?: number | null;
  system_size_kw?: number | null;
  annual_savings?: number | null;
  annual_energy_kwh?: number | null;
  roi_years?: number | null;
  selected_panel_brand?: string | null;
  selected_panel_model?: string | null;
  selected_panel_watts?: number | null;
  roof_area_m2?: number | null;
  system_cost_before_incentives?: number | null;
  federal_tax_credit?: number | null;
  net_system_cost?: number | null;
  selected_inverter_type?: string | null;
  energy_offset_pct?: number | null;
  lead_score?: number | null;
  lead_score_label?: string | null;
  pdf_downloaded?: boolean | null;
  pdf_generated?: boolean | null;
  quote_requested?: boolean | null;
  installer_contact_consent?: boolean | null;
  preferred_contact_method?: string | null;
  best_time_to_contact?: string | null;
  owns_home?: string | null;
  solar_timeline?: string | null;
  quote_notes?: string | null;
  next_follow_up_at?: string | null;
  email_sent_at?: string | null;
  notification_status?: string | null;
  solar_suitability_score?: number | null;
  twenty_year_savings?: number | null;
  utility_bill_file_path?: string | null;
  utility_bill_uploaded?: boolean | null;
  battery_added?: boolean | null;
  battery_brand?: string | null;
  battery_model?: string | null;
  battery_cost?: number | null;
  referral_code?: string | null;
  referred_by?: string | null;
  status?: string | null;
  created_at: string;
  updated_at?: string | null;
  report_snapshot?: unknown;
  snapshot_version?: unknown;
  snapshot_created_at?: unknown;
  snapshot_bill?: unknown;
  snapshot_metrics?: unknown;
  snapshot_carbon?: unknown;
};

type LeadsQueryResult = {
  data: DashboardLead[] | null;
  error: { message: string } | null;
  count?: number | null;
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[]; access?: string | string[] }>;
}) {
  const params = await searchParams;
  const initialView = normalizeDashboardView(params.view);
  const cookieStore = await cookies();
  const sessionAuth = verifyDashboardSessionCookie(
    cookieStore.get(DASHBOARD_SESSION_COOKIE)?.value,
  );
  const accessToken = getDashboardAccessToken();

  if (process.env.NODE_ENV === "production" && !accessToken) {
    return <DashboardAccessGate configurationMissing />;
  }

  if (accessToken && !sessionAuth.ok) {
    return <DashboardAccessGate accessDenied={params.access === "denied"} />;
  }

  const supabase = getSupabaseAdminClient();
  const scoredLeadSelect =
    "id, name, email, phone, address, monthly_bill, estimated_savings, panel_count, system_size_kw, annual_savings, annual_energy_kwh, roi_years, selected_panel_brand, selected_panel_model, selected_panel_watts, roof_area_m2, system_cost_before_incentives, federal_tax_credit, net_system_cost, selected_inverter_type, energy_offset_pct, lead_score, lead_score_label, pdf_downloaded, pdf_generated, quote_requested, solar_suitability_score, twenty_year_savings, utility_bill_uploaded, utility_bill_file_path, battery_added, battery_brand, battery_model, battery_cost, referral_code, referred_by, status, created_at, updated_at, report_snapshot";
  const scoredLeadSelectWithoutNewOptional =
    "id, name, email, phone, address, monthly_bill, estimated_savings, panel_count, system_size_kw, annual_savings, annual_energy_kwh, roi_years, selected_panel_brand, selected_panel_model, selected_panel_watts, roof_area_m2, system_cost_before_incentives, federal_tax_credit, net_system_cost, selected_inverter_type, energy_offset_pct, lead_score, lead_score_label, pdf_downloaded, pdf_generated, quote_requested, solar_suitability_score, twenty_year_savings, utility_bill_uploaded, utility_bill_file_path, status, created_at";
  const scoredLeadSelectWithoutUtilityBillPath =
    "id, name, email, phone, address, monthly_bill, estimated_savings, panel_count, system_size_kw, annual_savings, annual_energy_kwh, roi_years, selected_panel_brand, selected_panel_model, selected_panel_watts, roof_area_m2, system_cost_before_incentives, federal_tax_credit, net_system_cost, selected_inverter_type, energy_offset_pct, lead_score, lead_score_label, pdf_downloaded, pdf_generated, quote_requested, solar_suitability_score, twenty_year_savings, utility_bill_uploaded, status, created_at, report_snapshot";
  const extendedLeadSelect =
    "id, name, email, phone, address, monthly_bill, estimated_savings, panel_count, system_size_kw, annual_savings, annual_energy_kwh, roi_years, selected_panel_brand, selected_panel_model, selected_panel_watts, roof_area_m2, system_cost_before_incentives, federal_tax_credit, net_system_cost, selected_inverter_type, status, created_at";
  const baseLeadSelect =
    "id, name, email, phone, address, monthly_bill, estimated_savings, created_at";

  const queryLeads = withDashboardContactColumns(async (columns) => (await supabase
    .from("leads")
    .select(columns, { count: "exact" })
    .order("created_at", { ascending: false })
    .limit(DASHBOARD_RECORD_LIMIT)) as unknown as LeadsQueryResult,
    [...DASHBOARD_CONTACT_COLUMNS, "notification_status", "email_sent_at"]);
  let leadsResult = await queryLeads(scoredLeadSelect.replace("report_snapshot", DASHBOARD_SNAPSHOT_SELECT));

  if (
    leadsResult.error &&
    isMissingColumn(leadsResult.error.message, "utility_bill_file_path")
  ) {
    leadsResult = await queryLeads(scoredLeadSelectWithoutUtilityBillPath.replace("report_snapshot", DASHBOARD_SNAPSHOT_SELECT));
  }

  if (leadsResult.error && shouldRetryLegacySelect(leadsResult.error.message)) {
    leadsResult = await queryLeads(scoredLeadSelectWithoutNewOptional);
  }

  if (leadsResult.error && shouldRetryLegacySelect(leadsResult.error.message)) {
    leadsResult = await queryLeads(extendedLeadSelect);
  }

  if (leadsResult.error && shouldRetryLegacySelect(leadsResult.error.message)) {
    leadsResult = await queryLeads(baseLeadSelect);
  }

  const { data: leads, error: leadsError } = leadsResult;

  if (leadsError) {
    const issue = describeDashboardIssue(leadsError.message);

    return (
      <main className="relative min-h-screen bg-[radial-gradient(circle_at_top,_rgba(25,72,108,0.3),_transparent_36%),linear-gradient(180deg,#05070d_0%,#07111d_68%,#06070b_100%)] px-6 py-10 text-slate-100 md:px-10 lg:px-12">
        <div className="mx-auto max-w-4xl rounded-[2rem] border border-white/10 bg-white/5 p-6 backdrop-blur-xl">
          <p className="text-xs font-semibold uppercase tracking-[0.34em] text-cyan-300">
            Homeowner dashboard
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
            Dashboard data is not ready yet.
          </h1>
          <p className="mt-3 text-sm leading-7 text-slate-300">
            {issue.summary}
          </p>
          <p className="mt-3 rounded-[1.1rem] border border-white/10 bg-slate-950/40 px-4 py-3 text-xs leading-6 text-slate-300">
            {issue.detail}
          </p>
          <p className="mt-3 rounded-[1.1rem] border border-amber-300/15 bg-amber-300/10 px-4 py-3 text-xs leading-6 text-amber-100">
            Supabase response: {leadsError.message}
          </p>
        </div>
      </main>
    );
  }

  const {
    data: followUps,
    error: followUpsError,
    count: followUpCount,
  } = await supabase
    .from("lead_followups")
    .select(
      "id, lead_id, step_order, channel, title, body, scheduled_for, status, attempts, processed_at, delivery_message",
      { count: "exact" },
    )
    .order("scheduled_for", { ascending: false })
    .limit(DASHBOARD_RECORD_LIMIT);

  const leadList = leads ?? [];
  const followUpList = followUpsError ? [] : (followUps ?? []);
  const totalLeads = leadsResult.count ?? leadList.length;
  const queuedFollowUps = followUpsError
    ? null
    : followUpList.filter((item) => item.status === "queued").length;

  const followUpsByLeadId = new Map<string, typeof followUpList>();
  followUpList.forEach((followUp) => {
    const existing = followUpsByLeadId.get(followUp.lead_id) ?? [];
    existing.push(followUp);
    followUpsByLeadId.set(followUp.lead_id, existing);
  });

  const crmLeads: DashboardCrmLead[] = leadList.map((lead) => {
    const snapshot = readDashboardSnapshot(
      lead.report_snapshot ?? {
        version: lead.snapshot_version,
        createdAt: lead.snapshot_created_at,
        monthlyBill: lead.snapshot_bill,
        metrics: lead.snapshot_metrics,
        roofAnalysis: { carbonOffsetFactorKgPerMwh: lead.snapshot_carbon },
      },
    );
    const monthlyBill =
      positiveNumberOrNull(lead.monthly_bill) ?? snapshot?.monthlyBill ?? null;
    const annualEnergyKwh =
      positiveNumberOrNull(lead.annual_energy_kwh) ??
      snapshot?.metrics.annualKwh ??
      null;
    const annualSavings =
      positiveNumberOrNull(lead.annual_savings) ??
      positiveNumberOrNull(lead.estimated_savings) ??
      snapshot?.metrics.annualSavings ??
      null;
    const panelCount =
      positiveIntegerOrNull(lead.panel_count) ??
      snapshot?.metrics.panelCount ??
      null;
    const systemSizeKw =
      positiveNumberOrNull(lead.system_size_kw) ??
      snapshot?.metrics.systemKw ??
      null;
    const estimatedRoiYears =
      positiveNumberOrNull(lead.roi_years) ??
      snapshot?.metrics.paybackYears ??
      null;
    const energyOffsetPct =
      boundedNumberOrNull(lead.energy_offset_pct, 0, 100) ??
      snapshot?.metrics.coveragePct ??
      null;
    const carbonOffsetFactor = snapshot?.carbonOffsetFactorKgPerMwh ?? null;
    const calculatedScore = calculateLeadScore({
      annualSavings,
      email: lead.email,
      energyOffsetPct,
      monthlyBill,
      name: lead.name,
      panelCount,
      pdfDownloaded: lead.pdf_downloaded,
      pdfGenerated: lead.pdf_generated,
      phone: lead.phone ?? "",
      quoteRequested: lead.quote_requested,
      roofAreaM2: lead.roof_area_m2,
      selectedPanelBrand: lead.selected_panel_brand,
      selectedPanelModel: lead.selected_panel_model,
      selectedPanelWatts: lead.selected_panel_watts,
      solarSuitabilityScore: lead.solar_suitability_score,
      systemSizeKw,
      twentyYearSavings: finiteNumberOrNull(lead.twenty_year_savings),
      utilityBillUploaded: lead.utility_bill_uploaded,
    });
    const leadScore = finiteNumberOrNull(lead.lead_score);
    const dataQuality = getDashboardDataQuality({
      hasSnapshot: Boolean(snapshot),
      modelValues: [
        annualSavings,
        panelCount,
        systemSizeKw,
        annualEnergyKwh,
        estimatedRoiYears,
      ],
    });

    return {
      id: lead.id,
      contact: readDashboardContact(lead.installer_contact_consent, lead.preferred_contact_method, lead.best_time_to_contact),
      installerBrief: readInstallerBrief(lead),
      reportDelivery: readReportDelivery(lead.notification_status, lead.email_sent_at),
      nextFollowUpAt: lead.next_follow_up_at,
      name: formatName(lead.name),
      email: lead.email,
      phone: lead.phone ?? "",
      address: lead.address,
      monthlyBill,
      createdAt: lead.created_at,
      updatedAt: validTimestampOrNull(lead.updated_at),
      modelCreatedAt: snapshot?.createdAt ?? null,
      modelVersion: snapshot?.version ?? null,
      dataQuality,
      annualSavings,
      co2OffsetLbs:
        annualEnergyKwh !== null && carbonOffsetFactor !== null
          ? Math.round((annualEnergyKwh / 1000) * carbonOffsetFactor * 2.205)
          : null,
      estimatedRoiYears,
      panelCount,
      selectedInverterType: lead.selected_inverter_type ?? null,
      selectedPanelBrand: lead.selected_panel_brand ?? null,
      selectedPanelModel: lead.selected_panel_model ?? null,
      selectedPanelWatts: positiveNumberOrNull(lead.selected_panel_watts),
      energyOffsetPct,
      systemCostBeforeIncentives: positiveNumberOrNull(
        lead.system_cost_before_incentives,
      ),
      federalTaxCredit: nonNegativeNumberOrNull(lead.federal_tax_credit),
      netSystemCost: positiveNumberOrNull(lead.net_system_cost),
      systemSizeKw,
      leadScore,
      leadScoreExplanation:
        leadScore === null
          ? "Lead score was not captured for this record."
          : calculatedScore.explanation,
      leadScoreLabel:
        leadScore === null
          ? null
          : normalizeLeadScoreLabel(lead.lead_score_label, leadScore),
      reportUrl: buildReportPdfPath(lead.id),
      status:
        normalizeLeadStatus(lead.status) ??
        inferLegacyLeadStatus(followUpsByLeadId.get(lead.id) ?? []),
      pdfStatus: lead.pdf_generated === true ? "ready" : "pending",
      utilityBillUploaded: Boolean(lead.utility_bill_uploaded),
      batteryAdded: Boolean(lead.battery_added),
      batteryBrand: lead.battery_brand ?? null,
      batteryModel: lead.battery_model ?? null,
      batteryCost: nonNegativeNumberOrNull(lead.battery_cost),
      referralCode: lead.referral_code ?? null,
      referredBy: lead.referred_by ?? null,
      referralsMade: lead.referral_code
        ? leadList.filter(
            (candidate) => candidate.referred_by === lead.referral_code,
          ).length
        : 0,
    };
  });
  const averageSavingsValue = averageKnown(
    crmLeads.map((lead) => lead.annualSavings),
  );
  const averageSavings =
    averageSavingsValue === null ? null : Math.round(averageSavingsValue);
  const averageLeadScoreValue = averageKnown(
    crmLeads.map((lead) => lead.leadScore),
  );
  const averageLeadScore =
    averageLeadScoreValue === null ? null : Math.round(averageLeadScoreValue);
  const averagePayback = averageKnown(
    crmLeads.map((lead) => lead.estimatedRoiYears),
  );
  const totalPipelineValue = sumKnown(
    crmLeads.map((lead) => lead.systemCostBeforeIncentives),
  );
  const pdfGeneratedValues = leadList
    .map((lead) => lead.pdf_generated)
    .filter((value): value is boolean => typeof value === "boolean");
  const pdfsGenerated =
    pdfGeneratedValues.length === leadList.length
      ? pdfGeneratedValues.filter(Boolean).length
      : null;
  const lastUpdatedAt = latestTimestamp(crmLeads.map((lead) => lead.updatedAt));

  const crmFollowUps: DashboardCrmFollowUp[] = followUpList.map((item) => ({
    id: item.id,
    leadId: item.lead_id,
    stepOrder: item.step_order,
    channel: item.channel,
    title: item.title,
    message: item.body,
    scheduledFor: item.scheduled_for,
    status: item.status as DashboardCrmFollowUp["status"],
    attempts: item.attempts ?? 0,
    processedAt: item.processed_at ?? null,
    deliveryMessage: item.delivery_message ?? null,
  }));

  return (
    <DashboardCrm
      leads={crmLeads}
      followUps={crmFollowUps}
      initialView={initialView}
      stats={{
        totalLeads,
        leadHistoryLimited: leadsResult.count == null ? leadList.length >= DASHBOARD_RECORD_LIMIT : totalLeads > leadList.length,
        averageSavings,
        queuedFollowUps,
        pdfsGenerated,
        averageLeadScore,
        averagePayback,
        conversionRate: null,
        totalPipelineValue,
        lastUpdatedAt,
        loadedAt: new Date().toISOString(),
        totalFollowUps: followUpsError
          ? null
          : (followUpCount ?? followUpList.length),
      }}
    />
  );
}

function DashboardAccessGate({
  configurationMissing = false,
  accessDenied = false,
}: {
  configurationMissing?: boolean;
  accessDenied?: boolean;
}) {
  return (
    <main id="main-content" className="relative min-h-screen bg-[radial-gradient(circle_at_top,_rgba(25,72,108,0.3),_transparent_36%),linear-gradient(180deg,#05070d_0%,#07111d_68%,#06070b_100%)] px-4 py-8 text-slate-100 sm:px-6 md:px-10 lg:px-12">
      <div className="mx-auto max-w-4xl rounded-[2rem] border border-white/10 bg-white/5 p-5 backdrop-blur-xl sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.34em] text-cyan-300">
          Lead dashboard
        </p>

        {accessDenied && !configurationMissing ? (
          <p id="dashboard-access-error" role="alert" className="mt-4 text-sm text-rose-200">
            That access token was not accepted. Check the token and try again.
          </p>
        ) : null}
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
          {configurationMissing
            ? "Dashboard is not configured."
            : "Access required."}
        </h1>
        <p className="mt-3 text-sm leading-7 text-slate-300">
          {configurationMissing
            ? "Set DASHBOARD_ACCESS_TOKEN in Vercel to protect lead history before using this dashboard in production."
            : "Enter the dashboard access token to view lead history, PDF links, and follow-up status."}
        </p>

        {configurationMissing ? null : (
          <form
            action="/api/dashboard/session"
            method="post"
            className="mt-6 flex flex-col gap-3 sm:flex-row"
          >
            <input type="hidden" name="next" value="/dashboard" />
            <label className="sr-only" htmlFor="dashboard-access-token">
              Dashboard access token
            </label>
            <input
              id="dashboard-access-token"
              name="token"
              type="password"
              aria-invalid={accessDenied || undefined}
              aria-describedby={accessDenied ? "dashboard-access-error" : undefined}
              required
              autoComplete="current-password"
              placeholder="Dashboard token"
              className="flex-1 rounded-[1.1rem] border border-white/10 bg-slate-950/45 px-4 py-3 text-base text-white outline-none placeholder:text-slate-500 focus:border-cyan-300/35"
            />
            <Button type="submit" className="px-5 py-3 text-sm">
              Start secure session
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}

function shouldRetryLegacySelect(message: string) {
  const normalized = message.toLowerCase();
  return (
    normalized.includes("column") ||
    normalized.includes("schema cache") ||
    normalized.includes("could not find")
  );
}

function isMissingColumn(message: string, column: string) {
  return message.toLowerCase().includes(column.toLowerCase());
}

function validTimestampOrNull(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    return null;
  }

  return value;
}

function latestTimestamp(values: Array<string | null>) {
  return (
    values
      .filter((value): value is string => Boolean(value))
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null
  );
}

function normalizeLeadStatus(
  value?: string | null,
): DashboardLeadStatus | null {
  if (!value) {
    return null;
  }

  const normalized = value.trim().toLowerCase().replace(/\s+/g, "-");

  if (normalized === "quote-requested") {
    return "quoted";
  }

  if (
    normalized === "new" ||
    normalized === "contacted" ||
    normalized === "quoted" ||
    normalized === "closed-won" ||
    normalized === "closed-lost" ||
    normalized === "test-lead"
  ) {
    return normalized;
  }

  return null;
}

function describeDashboardIssue(message: string) {
  const normalized = message.toLowerCase();

  if (normalized.includes("invalid api key")) {
    return {
      summary:
        "Supabase rejected `SUPABASE_SERVICE_ROLE_KEY`. The dashboard cannot read saved leads until the service-role key matches the project in `SUPABASE_URL`.",
      detail:
        "In Supabase, open the same project shown in `SUPABASE_URL`, copy a fresh service_role key from Project Settings -> Data API / API Keys, update `SUPABASE_SERVICE_ROLE_KEY` in Vercel and `.env.local`, then redeploy or refresh.",
    };
  }

  if (
    normalized.includes("relation") ||
    normalized.includes("does not exist")
  ) {
    return {
      summary:
        "The dashboard connected to Supabase, but the lead dashboard tables are missing.",
      detail:
        "Dashboard data is not available yet. Confirm the lead, follow-up, and request event tables are configured for the same Supabase project used by Vercel.",
    };
  }

  return {
    summary:
      "Make sure the dashboard environment variables and Supabase tables are configured in the same project, then refresh this page.",
    detail:
      "If Vercel is pointed at the wrong Supabase project, or the `leads` table was not created there, this page will show the setup warning instead of the data view.",
  };
}
