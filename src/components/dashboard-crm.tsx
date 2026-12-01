"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  UserRound,
} from "lucide-react";
import {
  DashboardAnalyticsView,
  DashboardFollowUps,
  DashboardMetrics,
  DashboardOverview,
  DashboardPipelineBoard,
  DashboardWorkspace,
} from "@/components/dashboard-workspace";
import {
  buildDashboardAnalytics,
  normalizeDashboardView,
  scopeDashboardLeads,
  type DashboardPeriod,
  type DashboardView,
} from "@/lib/dashboard-analytics";
import { formatDisplayAddress } from "@/lib/address-format";
import { trackEvent } from "@/lib/analytics";
import { compareLeadPeriods } from "@/lib/lead-period-comparison";
import { matchesReportReference, reportReference } from "@/lib/report-reference";
import { formatName } from "@/lib/name-format";
import type { InstallerBrief } from "@/lib/installer-brief";
import { InstallerConversationBrief } from "./installer-conversation-brief";
import { ReminderAgenda, ReminderEditor } from "./dashboard-reminders";
import { ReportDeliveryDetail, ReportDeliveryQueue } from "./dashboard-report-delivery";
import type { ReportDelivery } from "@/lib/report-delivery-queue";
import {
  LEAD_SCORE_EXPLANATION,
  type LeadScoreLabel,
} from "@/lib/lead-scoring";
import {
  compareNullableNumbers,
  escapeDashboardCsvCell,
  selectVisibleLead,
  type DashboardRecordDataQuality,
} from "@/lib/dashboard-data";
import { getShortPanelBrand } from "@/lib/solarPanels";
import { CONTACT_REQUEST_LABELS, installerContactAction, type ContactRequest } from "@/lib/dashboard-contact";
import { followUpExportRows, groupFollowUpQueue, type QueueFilter } from "@/lib/dashboard-follow-up-queue";
import {
  LEAD_STATUS_OPTIONS,
  normalizeLeadStatus,
  type LeadStatus,
} from "@/lib/lead-status";

export type DashboardLeadStatus = LeadStatus;

export type DashboardCrmLead = {
  id: string;
  contact: { request: ContactRequest; preferredMethod: string | null; callbackTime?: string | null };
  installerBrief?: InstallerBrief | null;
  nextFollowUpAt?: string | null;
  reportDelivery?: ReportDelivery;
  name: string;
  email: string;
  phone: string;
  address: string;
  monthlyBill: number | null;
  createdAt: string;
  updatedAt: string | null;
  modelCreatedAt: string | null;
  modelVersion: number | null;
  dataQuality: DashboardRecordDataQuality;
  annualSavings: number | null;
  co2OffsetLbs: number | null;
  estimatedRoiYears: number | null;
  energyOffsetPct: number | null;
  panelCount: number | null;
  federalTaxCredit: number | null;
  netSystemCost: number | null;
  selectedInverterType: string | null;
  selectedPanelBrand: string | null;
  selectedPanelModel: string | null;
  selectedPanelWatts: number | null;
  systemCostBeforeIncentives: number | null;
  systemSizeKw: number | null;
  leadScore: number | null;
  leadScoreExplanation: string;
  leadScoreLabel: LeadScoreLabel | null;
  reportUrl: string;
  status: DashboardLeadStatus;
  pdfStatus: "ready" | "pending";
  utilityBillUploaded: boolean;
  batteryAdded: boolean;
  batteryBrand: string | null;
  batteryModel: string | null;
  batteryCost: number | null;
  referralCode: string | null;
  referredBy: string | null;
  referralsMade: number;
};

export type DashboardCrmFollowUp = {
  id: string;
  leadId: string;
  stepOrder: number;
  channel: string;
  title: string;
  message: string;
  scheduledFor: string;
  status:
    | "queued"
    | "scheduled"
    | "processing"
    | "sent"
    | "failed"
    | "needs_review"
    | "skipped";
  attempts: number;
  processedAt: string | null;
  deliveryMessage: string | null;
};

type DashboardCrmProps = {
  leads: DashboardCrmLead[];
  followUps: DashboardCrmFollowUp[];
  initialView?: DashboardView;
  stats: {
    totalLeads: number;
    leadHistoryLimited?: boolean;
    averageSavings: number | null;
    averageLeadScore: number | null;
    queuedFollowUps: number | null;
    pdfsGenerated: number | null;
    averagePayback: number | null;
    conversionRate: number | null;
    totalPipelineValue: number | null;
    lastUpdatedAt: string | null;
    loadedAt: string;
    totalFollowUps?: number | null;
  };
};

const statusColumns = LEAD_STATUS_OPTIONS;

const sortOptions = [
  { label: "Newest", value: "newest" },
  { label: "Savings high", value: "savings-desc" },
  { label: "Savings low", value: "savings-asc" },
] as const;

const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100";
const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.055] px-4 py-3 text-sm font-semibold text-white/80 transition hover:bg-white/[0.1] hover:text-white";
const successButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-4 py-3 text-sm font-semibold text-emerald-50 transition hover:bg-emerald-300/18";

type SortValue = (typeof sortOptions)[number]["value"];

function getReportDownloadPath(lead: DashboardCrmLead) {
  try {
    const url = new URL(lead.reportUrl, window.location.origin);
    url.searchParams.set("raw", "1");
    url.searchParams.set("download", "1");

    return `${url.pathname}?${url.searchParams.toString()}`;
  } catch {
    return "";
  }
}

function getSavedReportPath(leadId: string) {
  return `/report/${encodeURIComponent(leadId)}`;
}

function getDashboardAuthHeaders(
  headers: Record<string, string> = {},
): Record<string, string> {
  return headers;
}

function getUtilityBillDownloadPath(leadId: string, format?: "json") {
  const params = new URLSearchParams({
    leadId,
  });

  if (format) {
    params.set("format", format);
  }

  return `/api/utility-bills/download?${params.toString()}`;
}

export function DashboardCrm({
  leads,
  followUps,
  stats,
  initialView = "overview",
}: DashboardCrmProps) {
  const [leadItems, setLeadItems] = useState(leads);
  const [followUpItems, setFollowUpItems] = useState(followUps);
  const [selectedLeadId, setSelectedLeadId] = useState(leads[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<DashboardLeadStatus | "all">(
    "all",
  );
  const [sortBy, setSortBy] = useState<SortValue>("newest");
  const [pdfUnavailableIds] = useState<Set<string>>(() => new Set());
  const [utilityBillUnavailableIds] = useState<Set<string>>(() => new Set());
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const pendingStatusIds = useRef(new Set<string>());
  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [activeView, setActiveView] = useState<DashboardView>(initialView);
  const [period, setPeriod] = useState<DashboardPeriod>("30");
  const [includeTests, setIncludeTests] = useState(false);
  const [pipelineView, setPipelineView] = useState<"board" | "list">("list");
  const [listPage, setListPage] = useState(1);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [onlyStale, setOnlyStale] = useState(false);
  const [contactFilter, setContactFilter] = useState<ContactRequest | "all">("all");
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const asOf = stats.loadedAt;
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    const restoreView = () =>
      setActiveView(
        normalizeDashboardView(
          new URLSearchParams(window.location.search).get("view"),
        ),
      );
    window.addEventListener("popstate", restoreView);
    return () => window.removeEventListener("popstate", restoreView);
  }, []);

  const navigateView = (view: DashboardView) => {
    if (view === activeView) return;
    const url = new URL(window.location.href);
    url.searchParams.set("view", view);
    window.history.pushState(null, "", `${url.pathname}${url.search}`);
    setActiveView(view);
  };

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setLeadItems(leads);
      setSelectedLeadId((current) => current || leads[0]?.id || "");
    });

    return () => window.cancelAnimationFrame(frame);
  }, [leads]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() =>
      setFollowUpItems(followUps),
    );

    return () => window.cancelAnimationFrame(frame);
  }, [followUps]);

  const scopedLeads = useMemo(
    () => scopeDashboardLeads(leadItems, period, includeTests, asOf),
    [leadItems, period, includeTests, asOf],
  );
  const analytics = useMemo(
    () => buildDashboardAnalytics(scopedLeads, asOf, period),
    [scopedLeads, asOf, period],
  );
  const scopedLeadIds = new Set(scopedLeads.map((lead) => lead.id));
  const scopedFollowUps = followUpItems.filter((item) =>
    scopedLeadIds.has(item.leadId),
  );
  const queue = groupFollowUpQueue(scopedFollowUps, asOf);
  const queueAvailable = stats.queuedFollowUps !== null;

  const filteredLeads = useMemo(() => {
    const normalizedQuery = deferredSearch.trim().toLowerCase();

    const nextLeads = scopedLeads
      .filter((lead) => {
        if (contactFilter !== "all" && lead.contact.request !== contactFilter) return false;
        if (onlyStale && !analytics.stale.some((item) => item.id === lead.id)) {
          return false;
        }
        if (statusFilter !== "all" && lead.status !== statusFilter) {
          return false;
        }

        if (!normalizedQuery) {
          return true;
        }

        return matchesReportReference(lead.id, normalizedQuery) || [lead.name, lead.email, lead.phone, lead.address]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      })
      .sort((a, b) => {
        if (sortBy === "savings-desc") {
          return compareNullableNumbers(
            a.annualSavings,
            b.annualSavings,
            "desc",
          );
        }

        if (sortBy === "savings-asc") {
          return compareNullableNumbers(
            a.annualSavings,
            b.annualSavings,
            "asc",
          );
        }

        return (
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });

    return nextLeads;
  }, [
    deferredSearch,
    contactFilter,
    scopedLeads,
    sortBy,
    statusFilter,
    onlyStale,
    analytics.stale,
  ]);

  const selectedLead = selectVisibleLead(filteredLeads, selectedLeadId);

  const followUpsForSelected = selectedLead
    ? followUpItems.filter((followUp) => followUp.leadId === selectedLead.id)
    : [];
  const pageCount = Math.max(1, Math.ceil(filteredLeads.length / 25));
  const currentPage = Math.min(listPage, pageCount);
  const tableLeads = filteredLeads.slice(
    (currentPage - 1) * 25,
    currentPage * 25,
  );

  const openLead = (id: string) => {
    setContactFilter("all");
    setOnlyStale(false);
    setSearch("");
    setStatusFilter("all");
    setSelectedLeadId(id);
    navigateView("pipeline");
    showSelectedLead();
  };
  const showSelectedLead = () => {
    window.requestAnimationFrame(() => {
      const detail = document.getElementById("crm-selected-lead");
      detail?.scrollIntoView({ block: "start", behavior: "instant" });
      detail?.focus({ preventScroll: true });
    });
  };
  const selectLead = (id: string) => {
    setSelectedLeadId(id);
    showSelectedLead();
  };
  const openStage = (status: DashboardLeadStatus) => {
    setContactFilter("all");
    setOnlyStale(false);
    setSearch("");
    setStatusFilter(status);
    setListPage(1);
    navigateView("pipeline");
  };
  const openStale = () => {
    setContactFilter("all");
    setSearch("");
    setStatusFilter("all");
    setOnlyStale(true);
    setListPage(1);
    navigateView("pipeline");
  };

  const signOut = async () => {
    try {
      const response = await fetch("/api/dashboard/session", {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("Could not sign out. Try again.");
      window.location.reload();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not sign out.",
      );
    }
  };

  const handlePdfDownload = async (lead: DashboardCrmLead) => {
    if (pdfUnavailableIds.has(lead.id)) {
      return;
    }

    setActionError("");

    try {
      const downloadPath = getReportDownloadPath(lead);

      if (!downloadPath) {
        throw new Error("Signed PDF link is unavailable.");
      }

      const response = await fetch(downloadPath, {
        credentials: "same-origin",
        headers: getDashboardAuthHeaders(),
      });
      const contentType = response.headers.get("content-type") ?? "";

      if (!response.ok || !contentType.includes("application/pdf")) {
        throw new Error("PDF endpoint did not return a PDF.");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = buildPdfFilename(lead);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      trackEvent("pdf_downloaded", {
        lead_id: lead.id,
      });
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "The PDF could not be downloaded.",
      );
    }
  };

  const handleUtilityBillView = async (lead: DashboardCrmLead) => {
    if (!lead.utilityBillUploaded || utilityBillUnavailableIds.has(lead.id)) {
      return;
    }

    setActionError("");

    try {
      const response = await fetch(
        getUtilityBillDownloadPath(lead.id, "json"),
        {
          cache: "no-store",
          credentials: "same-origin",
          headers: getDashboardAuthHeaders(),
        },
      );
      const payload: { url?: string } = await response.json().catch(() => ({}));

      if (!response.ok || !payload.url) {
        throw new Error("Utility bill is unavailable.");
      }

      window.open(
        getUtilityBillDownloadPath(lead.id),
        "_blank",
        "noopener,noreferrer",
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "The utility bill could not be opened.",
      );
    }
  };

  const handleSendFollowUpNow = async (followUp: DashboardCrmFollowUp) => {
    if (
      followUp.status === "processing" ||
      leadItems.find((lead) => lead.id === followUp.leadId)?.status ===
        "test-lead"
    ) {
      return;
    }
    const previousFollowUp = followUp;
    setActionError("");

    setFollowUpItems((current) =>
      current.map((item) =>
        item.id === followUp.id
          ? {
              ...item,
              attempts: item.attempts + 1,
              deliveryMessage: "Sending now...",
              processedAt: item.processedAt,
              status: "processing",
            }
          : item,
      ),
    );

    try {
      const response = await fetch("/api/follow-ups/send-now", {
        credentials: "same-origin",
        method: "POST",
        headers: getDashboardAuthHeaders({
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({ followUpId: followUp.id }),
      });
      const payload: {
        message?: string;
        followUp?: {
          attempts: number;
          deliveryMessage: string | null;
          processedAt: string | null;
          status: DashboardCrmFollowUp["status"];
        };
      } = await response.json().catch(() => ({}));

      if (!response.ok || !payload.followUp) {
        throw new Error(payload.message ?? "Unable to send follow-up");
      }

      setFollowUpItems((current) =>
        current.map((item) =>
          item.id === followUp.id
            ? {
                ...item,
                attempts: payload.followUp?.attempts ?? item.attempts,
                deliveryMessage:
                  payload.followUp?.deliveryMessage ?? item.deliveryMessage,
                processedAt: payload.followUp?.processedAt ?? item.processedAt,
                status: payload.followUp?.status ?? item.status,
              }
            : item,
        ),
      );
    } catch (error) {
      setFollowUpItems((current) =>
        current.map((item) =>
          item.id === followUp.id ? previousFollowUp : item,
        ),
      );
      setActionError(
        error instanceof Error ? error.message : "Unable to send follow-up.",
      );
    }
  };

  const handleStatusChange = async (
    lead: DashboardCrmLead,
    nextStatus: DashboardLeadStatus,
  ) => {
    if (deletingIds.has(lead.id) || pendingStatusIds.current.has(lead.id)) {
      return;
    }

    pendingStatusIds.current.add(lead.id);
    const previousStatus = lead.status;
    setActionError("");
    setActionSuccess("");

    setUpdatingIds((current) => new Set(current).add(lead.id));
    setLeadItems((current) =>
      current.map((item) =>
        item.id === lead.id ? { ...item, status: nextStatus } : item,
      ),
    );

    try {
      const response = await fetch("/api/leads/status", {
        credentials: "same-origin",
        method: "PATCH",
        headers: getDashboardAuthHeaders({
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({
          leadId: lead.id,
          status: nextStatus,
          expectedUpdatedAt: lead.updatedAt ?? undefined,
        }),
      });

      const payload = await response.json().catch(() => null);
      const savedStatus = normalizeLeadStatus(payload?.lead?.status);
      const updatedAt = payload?.lead?.updatedAt;
      if (!response.ok) {
        throw new Error(payload?.message ?? "Unable to update status.");
      }
      if (
        payload?.lead?.id !== lead.id ||
        !savedStatus ||
        typeof updatedAt !== "string" ||
        !Number.isFinite(Date.parse(updatedAt))
      ) {
        throw new Error(
          "The saved status could not be confirmed. Refresh the dashboard before retrying.",
        );
      }
      setLeadItems((current) =>
        current.map((item) =>
          item.id === lead.id ? { ...item, status: savedStatus, updatedAt } : item,
        ),
      );
    } catch (error) {
      setLeadItems((current) =>
        current.map((item) =>
          item.id === lead.id ? { ...item, status: previousStatus } : item,
        ),
      );
      setActionError(
        error instanceof Error ? error.message : "Unable to update status.",
      );
    } finally {
      pendingStatusIds.current.delete(lead.id);
      setUpdatingIds((current) => {
        const next = new Set(current);
        next.delete(lead.id);
        return next;
      });
    }
  };

  const handleDeleteLead = async (lead: DashboardCrmLead) => {
    if (
      updatingIds.has(lead.id) ||
      deletingIds.has(lead.id) ||
      !window.confirm(
        `Permanently delete ${formatName(lead.name) || "this lead"}? This removes the lead, related follow-ups and consent history, and any uploaded utility bill. This cannot be undone.`,
      )
    ) {
      return;
    }

    setActionError("");
    setActionSuccess("");
    setDeletingIds((current) => new Set(current).add(lead.id));

    try {
      const response = await fetch(
        `/api/leads/${encodeURIComponent(lead.id)}`,
        {
          credentials: "same-origin",
          method: "DELETE",
        },
      );
      const payload: { message?: string } = await response
        .json()
        .catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.message ?? "Unable to delete this lead.");
      }

      const nextVisibleLeadId =
        filteredLeads.find((item) => item.id !== lead.id)?.id ?? "";
      setLeadItems((current) => current.filter((item) => item.id !== lead.id));
      setFollowUpItems((current) =>
        current.filter((item) => item.leadId !== lead.id),
      );
      setSelectedLeadId((current) =>
        current === lead.id ? nextVisibleLeadId : current,
      );
      setActionSuccess("Lead and its related data were deleted.");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Unable to delete this lead.",
      );
    } finally {
      setDeletingIds((current) => {
        const next = new Set(current);
        next.delete(lead.id);
        return next;
      });
    }
  };

  const exportCsv = () => {
    const isQueue = activeView === "follow-ups";
    if (isQueue && !queueAvailable) return;
    const rows = isQueue ? followUpExportRows(queue[queueFilter]) : [
      [
        "name",
        "email",
        "phone",
        "address",
        "monthly_bill",
        "annual_savings",
        "lead_score",
        "lead_score_label",
        "roi_years",
        "co2_offset",
        "energy_offset_pct",
        "selected_panel_brand",
        "selected_panel_model",
        "selected_panel_watts",
        "utility_bill_uploaded",
        "battery_added",
        "battery_brand",
        "battery_model",
        "battery_cost",
        "referral_code",
        "referred_by",
        "system_cost_before_incentives",
        "federal_tax_credit",
        "net_system_cost",
        "selected_inverter_type",
        "status",
        "created_at",
        "installer_contact_request",
        "preferred_installer_contact_method",
        "preferred_callback_time",
      ],
      ...(activeView === "pipeline" ? filteredLeads : scopedLeads).map(
        (lead) => [
          lead.name,
          lead.email,
          lead.phone,
          formatDisplayAddress(lead.address),
          lead.monthlyBill === null ? "" : String(Math.round(lead.monthlyBill)),
          lead.annualSavings === null
            ? ""
            : String(Math.round(lead.annualSavings)),
          lead.leadScore === null ? "" : String(lead.leadScore),
          lead.leadScoreLabel ?? "",
          lead.estimatedRoiYears === null ? "" : String(lead.estimatedRoiYears),
          lead.co2OffsetLbs === null
            ? ""
            : String(Math.round(lead.co2OffsetLbs)),
          lead.energyOffsetPct === null
            ? ""
            : String(Math.round(lead.energyOffsetPct)),
          lead.selectedPanelBrand ?? "",
          lead.selectedPanelModel ?? "",
          lead.selectedPanelWatts === null
            ? ""
            : String(lead.selectedPanelWatts),
          lead.utilityBillUploaded ? "Yes" : "No",
          lead.batteryAdded ? "Yes" : "No",
          lead.batteryBrand ?? "",
          lead.batteryModel ?? "",
          lead.batteryCost === null ? "" : String(Math.round(lead.batteryCost)),
          lead.referralCode ?? "",
          lead.referredBy ?? "",
          lead.systemCostBeforeIncentives === null
            ? ""
            : String(Math.round(lead.systemCostBeforeIncentives)),
          lead.federalTaxCredit === null
            ? ""
            : String(Math.round(lead.federalTaxCredit)),
          lead.netSystemCost === null
            ? ""
            : String(Math.round(lead.netSystemCost)),
          lead.selectedInverterType ?? "",
          getStatusLabel(lead.status),
          lead.createdAt,
          CONTACT_REQUEST_LABELS[lead.contact.request],
          lead.contact.preferredMethod ?? "",
          lead.contact.callbackTime ?? "",
        ],
      ),
    ];
    const csv = rows
      .map((row) => row.map(escapeDashboardCsvCell).join(","))
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    const fileScope = isQueue ? `follow-ups-${queueFilter}` : "leads";
    anchor.download = `solartelligence-${fileScope}-${period === "all" ? "all-loaded" : `${period}-days`}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <DashboardWorkspace
      view={activeView}
      onNavigate={navigateView}
      period={period}
      onPeriodChange={(value) => {
        setPeriod(value);
        setListPage(1);
      }}
      includeTests={includeTests}
      onIncludeTestsChange={(value) => {
        setIncludeTests(value);
        setListPage(1);
      }}
      onExport={exportCsv}
      exportDisabled={activeView === "follow-ups" && !queueAvailable}
      onRefresh={() => {
        setIsRefreshing(true);
        window.location.reload();
      }}
      onSignOut={() => void signOut()}
      isRefreshing={isRefreshing}
      loadedCount={leadItems.length}
      totalCount={Math.max(
        leadItems.length,
        stats.totalLeads - (leads.length - leadItems.length),
      )}
      asOf={asOf}
    >
      {actionError ? (
        <p
          role="alert"
          aria-live="polite"
          className="rounded-[1rem] border border-rose-300/20 bg-rose-300/10 px-4 py-3 text-sm text-rose-100"
        >
          {actionError}
        </p>
      ) : null}
      {actionSuccess ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-[1rem] border border-emerald-300/20 bg-emerald-300/10 px-4 py-3 text-sm text-emerald-100"
        >
          {actionSuccess}
        </p>
      ) : null}

      {activeView === "overview" ? (
        <DashboardOverview
          analytics={analytics}
          leads={scopedLeads}
          failedCount={queueAvailable ? queue.attention.length : null}
          onAttention={() => { setQueueFilter("attention"); navigateView("follow-ups"); }}
          onContact={(request) => {
            setOnlyStale(false);
            setStatusFilter("all");
            setSearch("");
            setContactFilter(request);
            setListPage(1);
            navigateView("pipeline");
          }}
          onNavigate={navigateView}
          onSelect={openLead}
          onStage={openStage}
          onStale={openStale}
        />
      ) : null}
      {activeView === "analytics" ? (
        <DashboardAnalyticsView analytics={analytics} comparison={compareLeadPeriods(
          leadItems, period, asOf, includeTests, stats.leadHistoryLimited ?? stats.totalLeads > leads.length,
        )} />
      ) : null}
      {activeView === "follow-ups" ? (
        <div className="crm-view-content">
        <ReminderAgenda leads={leadItems} asOf={asOf} onOpen={id => {
          if (!scopedLeadIds.has(id)) setPeriod("all");
          openLead(id);
        }} />
        <ReportDeliveryQueue leads={scopedLeads} onOpen={openLead} />
        <DashboardFollowUps
          leads={scopedLeads}
          queue={queue}
          filter={queueFilter}
          onFilter={setQueueFilter}
          available={queueAvailable}
          totalCount={stats.totalFollowUps ?? null}
          onSelect={openLead}
          onSend={(followUp) => void handleSendFollowUpNow(followUp)}
        />
        </div>
      ) : null}
      {activeView === "pipeline" ? (
        <div className="crm-view-content">
          <DashboardMetrics analytics={analytics} />
          <section className="crm-pipeline-grid">
            <div className="min-w-0">
              <div className="crm-pipeline-controls">
                <button
                  className="crm-button crm-button-secondary"
                  aria-pressed={onlyStale}
                  onClick={() => {
                    setOnlyStale(!onlyStale);
                    setListPage(1);
                  }}
                >
                  {onlyStale
                    ? "Showing untouched 7+ days"
                    : "Untouched 7+ days"}
                </button>
                <label className="crm-search">
                  <Search
                    className="h-4 w-4 text-cyan-200"
                    aria-hidden="true"
                  />
                  <input
                    aria-label="Search leads"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setListPage(1);
                    }}
                    placeholder="Name, email, phone, address, or report ID"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Select
                    label="Status"
                    value={statusFilter}
                    onChange={(value) => {
                      setStatusFilter(value as DashboardLeadStatus | "all");
                      setListPage(1);
                    }}
                    options={[
                      { label: "All stages", value: "all" },
                      ...statusColumns.map((column) => ({
                        label: column.label,
                        value: column.id,
                      })),
                    ]}
                  />
                  <Select
                    label="Installer contact"
                    value={contactFilter}
                    onChange={(value) => {
                      setContactFilter(value as ContactRequest | "all");
                      setListPage(1);
                    }}
                    options={[
                      { label: "All contact preferences", value: "all" },
                      ...Object.entries(CONTACT_REQUEST_LABELS).map(([value, label]) => ({ label, value })),
                    ]}
                  />
                  <Select
                    label="Sort"
                    value={sortBy}
                    onChange={(value) => {
                      setSortBy(value as SortValue);
                      setListPage(1);
                    }}
                    options={sortOptions}
                  />
                </div>
                <div
                  className="crm-view-toggle"
                  role="group"
                  aria-label="Pipeline layout"
                >
                  <button
                    aria-pressed={pipelineView === "list"}
                    onClick={() => setPipelineView("list")}
                  >
                    List
                  </button>
                  <button
                    aria-pressed={pipelineView === "board"}
                    onClick={() => setPipelineView("board")}
                  >
                    Board
                  </button>
                </div>
                {selectedLead ? (
                  <button
                    className="crm-button crm-button-secondary"
                    onClick={showSelectedLead}
                  >
                    View selected lead
                  </button>
                ) : null}
              </div>
              <p className="mb-4 text-xs leading-5 text-slate-400">
                {LEAD_SCORE_EXPLANATION}
              </p>

              {filteredLeads.length ? (
                <div className="mt-4 grid gap-4">
                  {pipelineView === "board" ? (
                    <DashboardPipelineBoard
                      leads={filteredLeads}
                      selectedId={selectedLead?.id ?? ""}
                      updatingIds={new Set([...updatingIds, ...deletingIds])}
                      includeTests={includeTests}
                      onSelect={selectLead}
                      onStatusChange={(lead, status) =>
                        void handleStatusChange(lead, status)
                      }
                    />
                  ) : (
                    <>
                      <div
                        className="crm-lead-list overflow-x-auto"
                        tabIndex={0}
                        aria-label="Lead list"
                      >
                        <LeadTable
                          leads={tableLeads}
                          onDownloadPdf={handlePdfDownload}
                          onDeleteLead={(lead) => void handleDeleteLead(lead)}
                          onSelectLead={selectLead}
                          onStatusChange={(lead, nextStatus) =>
                            void handleStatusChange(lead, nextStatus)
                          }
                          pdfUnavailableIds={pdfUnavailableIds}
                          selectedLeadId={selectedLead?.id ?? ""}
                          deletingIds={deletingIds}
                          updatingIds={updatingIds}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
                        <span>
                          {filteredLeads.length} matching leads / Page{" "}
                          {currentPage} of {pageCount}
                        </span>
                        <div className="flex gap-2">
                          <button
                            className="crm-button crm-button-secondary"
                            disabled={currentPage === 1}
                            onClick={() => setListPage(currentPage - 1)}
                          >
                            Previous
                          </button>
                          <button
                            className="crm-button crm-button-secondary"
                            disabled={currentPage === pageCount}
                            onClick={() => setListPage(currentPage + 1)}
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <EmptyState
                  title="No leads match this view"
                  description="Try clearing the search or changing the stage, contact preference, or submission period."
                />
              )}
            </div>

            <aside
              className="crm-lead-detail"
              id="crm-selected-lead"
              tabIndex={-1}
              aria-label="Selected lead details"
            >
              {selectedLead ? (
                <LeadDetailPanel
                  onReportAccepted={id => setLeadItems(items => items.map(item => item.id === id ? { ...item, reportDelivery: "accepted" } : item))}
                  followUps={followUpsForSelected}
                  lead={selectedLead}
                  onReminderSaved={(id, at, updatedAt) => setLeadItems(items =>
                    items.map(item => item.id === id ? { ...item, nextFollowUpAt: at, updatedAt } : item))}
                  onDownloadPdf={() => handlePdfDownload(selectedLead)}
                  onDeleteLead={() => void handleDeleteLead(selectedLead)}
                  onStatusChange={(nextStatus) =>
                    void handleStatusChange(selectedLead, nextStatus)
                  }
                  isUpdating={updatingIds.has(selectedLead.id)}
                  onViewUtilityBill={() =>
                    void handleUtilityBillView(selectedLead)
                  }
                  onSendFollowUpNow={(followUp) =>
                    void handleSendFollowUpNow(followUp)
                  }
                  pdfUnavailable={pdfUnavailableIds.has(selectedLead.id)}
                  isDeleting={deletingIds.has(selectedLead.id)}
                  utilityBillUnavailable={utilityBillUnavailableIds.has(
                    selectedLead.id,
                  )}
                />
              ) : (
                <EmptyState
                  title="Select a lead"
                  description="Lead details, PDF status, and follow-up actions will appear here."
                />
              )}
            </aside>
          </section>
        </div>
      ) : null}
    </DashboardWorkspace>
  );
}

function LeadTable({
  leads,
  onDownloadPdf,
  onDeleteLead,
  onSelectLead,
  onStatusChange,
  pdfUnavailableIds,
  selectedLeadId,
  deletingIds,
  updatingIds,
}: {
  leads: DashboardCrmLead[];
  onDownloadPdf: (lead: DashboardCrmLead) => void;
  onDeleteLead: (lead: DashboardCrmLead) => void;
  onSelectLead: (leadId: string) => void;
  onStatusChange: (lead: DashboardCrmLead, status: DashboardLeadStatus) => void;
  pdfUnavailableIds: Set<string>;
  selectedLeadId: string;
  deletingIds: Set<string>;
  updatingIds: Set<string>;
}) {
  return (
    <div className="overflow-hidden rounded-[1.2rem] border border-white/10 bg-slate-950/48">
      <div className="hidden grid-cols-[minmax(18rem,1.45fr)_0.8fr_minmax(8.25rem,0.92fr)_0.72fr_0.9fr_1.05fr] gap-5 border-b border-white/8 px-5 py-3.5 text-[0.58rem] font-semibold uppercase tracking-[0.18em] text-slate-500 lg:grid">
        <span>Lead</span>
        <span>Savings</span>
        <span>Score</span>
        <span>Payback</span>
        <span>Status</span>
        <span className="text-right">Actions</span>
      </div>

      <div className="divide-y divide-white/8">
        {leads.map((lead) => {
          const selected = selectedLeadId === lead.id;
          const pdfUnavailable = pdfUnavailableIds.has(lead.id);

          return (
            <article
              key={lead.id}
              className={`grid gap-5 px-5 py-5 transition lg:grid-cols-[minmax(18rem,1.45fr)_0.8fr_minmax(8.25rem,0.92fr)_0.72fr_0.9fr_1.05fr] lg:items-center ${
                selected
                  ? "bg-cyan-300/[0.075] ring-1 ring-inset ring-cyan-200/25"
                  : "hover:bg-white/[0.035]"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectLead(lead.id)}
                className="min-w-0 text-left"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full border border-cyan-200/18 bg-cyan-300/10 text-sm font-bold text-cyan-100">
                    {(formatName(lead.name) || "H").slice(0, 1)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-white">
                      {formatName(lead.name) || "Homeowner"}
                    </span>
                    <span className="mt-1 block line-clamp-1 text-xs text-slate-400">
                      {formatDisplayAddress(lead.address)}
                    </span>
                    <span className="mt-1 block truncate text-[0.68rem] font-semibold text-cyan-100/78">
                      Panel: {formatPanelSelection(lead)}
                    </span>
                    {lead.utilityBillUploaded ? (
                      <span className="mt-2 inline-flex rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-[0.12em] text-emerald-100">
                        Bill uploaded
                      </span>
                    ) : null}
                  </span>
                </div>
              </button>

              <TableMetric
                label="Savings"
                value={formatMoneyMaybe(lead.annualSavings)}
              />
              <div className="flex min-w-0 items-center gap-3 justify-self-start">
                <LeadScoreBadge
                  label={lead.leadScoreLabel}
                  score={lead.leadScore}
                />
                <span className="text-sm font-semibold text-white lg:hidden">
                  {lead.leadScore === null
                    ? "Not captured"
                    : `${lead.leadScore}/100`}
                </span>
              </div>
              <div className="lg:pl-2">
                <TableMetric
                  label="Payback"
                  value={formatYearsMaybe(lead.estimatedRoiYears)}
                />
              </div>
              <StatusSelect
                ariaLabel={`Status for ${formatName(lead.name) || "homeowner"}`}
                disabled={updatingIds.has(lead.id) || deletingIds.has(lead.id)}
                value={lead.status}
                onChange={(nextStatus) => onStatusChange(lead, nextStatus)}
              />
              <div className="flex flex-wrap items-center justify-start gap-2 lg:justify-end">
                {pdfUnavailable ? (
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-500">
                    PDF unavailable
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onDownloadPdf(lead)}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-100"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    PDF
                  </button>
                )}
                <a
                  href={getSavedReportPath(lead.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-10 items-center rounded-full border border-white/10 bg-white/[0.055] px-3.5 py-2 text-xs font-semibold text-white/78 transition hover:bg-white/[0.1] hover:text-white"
                >
                  Open
                </a>
                <InstallerContactLink lead={lead} />
                <button
                  type="button"
                  aria-label={`Delete ${formatName(lead.name) || "this lead"}`}
                  disabled={
                    deletingIds.has(lead.id) || updatingIds.has(lead.id)
                  }
                  onClick={() => onDeleteLead(lead)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-rose-300/25 bg-rose-300/10 px-3.5 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-300/18 disabled:cursor-wait disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {deletingIds.has(lead.id) ? "Deleting..." : "Delete"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function TableMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[0.58rem] font-semibold uppercase tracking-[0.16em] text-slate-500 lg:hidden">
        {label}
      </p>
      <p className="text-sm font-semibold text-white">{value}</p>
    </div>
  );
}

function InstallerContactLink({ lead }: { lead: DashboardCrmLead }) {
  const action = installerContactAction(lead);
  return action ? <a href={action.href} className="inline-flex min-h-11 items-center rounded-full border border-ridge px-3 text-sm font-semibold text-ink hover:border-sky-200">{action.label}</a> : null;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function LeadPipelineCard({
  isSelected,
  isUpdating,
  lead,
  onDownloadPdf,
  onSelect,
  onStatusChange,
  pdfUnavailable,
}: {
  isSelected: boolean;
  isUpdating: boolean;
  lead: DashboardCrmLead;
  onDownloadPdf: () => void;
  onSelect: () => void;
  onStatusChange: (status: DashboardLeadStatus) => void;
  pdfUnavailable: boolean;
}) {
  return (
    <article
      className={`rounded-[1rem] border p-3 text-left transition ${
        isSelected
          ? "border-cyan-300/45 bg-cyan-300/10"
          : "border-white/8 bg-white/[0.04] hover:border-white/18 hover:bg-white/[0.06]"
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        className="block w-full text-left"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-white">
              {formatName(lead.name) || "Homeowner"}
            </h3>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-400">
              {formatDisplayAddress(lead.address)}
            </p>
            <p className="mt-1 truncate text-[0.68rem] font-semibold text-cyan-100/78">
              Panel: {formatPanelSelection(lead)}
            </p>
          </div>
          <LeadScoreBadge label={lead.leadScoreLabel} score={lead.leadScore} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          <MiniMetric
            label="Savings"
            value={formatMoneyMaybe(lead.annualSavings)}
          />
          <MiniMetric
            label="Lead score"
            value={
              lead.leadScore === null ? "Unknown" : `${lead.leadScore}/100`
            }
          />
          <MiniMetric
            label="Payback"
            value={formatYearsMaybe(lead.estimatedRoiYears)}
          />
        </div>
      </button>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
        <StatusSelect
          disabled={isUpdating}
          value={lead.status}
          onChange={onStatusChange}
        />
        {pdfUnavailable ? (
          <span className="text-xs font-semibold text-slate-500">
            PDF unavailable
          </span>
        ) : (
          <button
            type="button"
            onClick={onDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-100"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            PDF
          </button>
        )}
        <InstallerContactLink lead={lead} />
      </div>
    </article>
  );
}

function LeadDetailPanel({
  onReportAccepted,
  onReminderSaved,
  followUps,
  lead,
  isDeleting,
  isUpdating,
  onDeleteLead,
  onDownloadPdf,
  onSendFollowUpNow,
  onStatusChange,
  onViewUtilityBill,
  pdfUnavailable,
  utilityBillUnavailable,
}: {
  onReminderSaved: (id: string, at: string | null, updatedAt: string) => void;
  onReportAccepted: (id: string) => void;
  followUps: DashboardCrmFollowUp[];
  lead: DashboardCrmLead;
  isDeleting: boolean;
  isUpdating: boolean;
  onDeleteLead: () => void;
  onDownloadPdf: () => void;
  onSendFollowUpNow: (followUp: DashboardCrmFollowUp) => void;
  onStatusChange: (status: DashboardLeadStatus) => void;
  onViewUtilityBill: () => void;
  pdfUnavailable: boolean;
  utilityBillUnavailable: boolean;
}) {
  return (
    <section className="rounded-[1.7rem] border border-white/10 bg-white/[0.045] p-5 shadow-[0_18px_70px_rgba(2,8,20,0.32)] backdrop-blur-xl lg:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-cyan-300">
            Lead detail
          </p>
          <h2 className="mt-2 truncate text-2xl font-semibold tracking-tight text-white">
            {formatName(lead.name) || "Homeowner"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            {formatDisplayAddress(lead.address)}
          </p>
          {reportReference(lead.id) && <p className="mt-1 text-xs text-slate-400">
            Report ID: <span className="select-all font-mono text-ink">{reportReference(lead.id)}</span>
          </p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <LeadScoreBadge label={lead.leadScoreLabel} score={lead.leadScore} />
          <StatusBadge status={lead.status} />
          {lead.utilityBillUploaded ? <BillVerifiedBadge /> : null}
        </div>
      </div>

      <div className="mt-4 grid gap-2 rounded-[1.1rem] border border-amber-300/15 bg-amber-300/[0.06] p-3 text-xs sm:grid-cols-3">
        <div>
          <p className="font-semibold uppercase tracking-[0.16em] text-slate-500">
            Data status
          </p>
          <p className="mt-1 font-semibold text-amber-100">
            {getDataQualityLabel(lead.dataQuality)}
          </p>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-[0.16em] text-slate-500">
            Record updated
          </p>
          <p className="mt-1 font-semibold text-white">
            {formatDateTimeMaybe(lead.updatedAt)}
          </p>
        </div>
        <div>
          <p className="font-semibold uppercase tracking-[0.16em] text-slate-500">
            Model snapshot
          </p>
          <p className="mt-1 font-semibold text-white">
            {lead.modelVersion !== null && lead.modelCreatedAt
              ? `v${lead.modelVersion} - ${formatDateTime(lead.modelCreatedAt)}`
              : "Not captured"}
          </p>
        </div>
      </div>

      <div className="mt-5 rounded-[1.1rem] border border-white/8 bg-slate-950/38 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[0.62rem] font-semibold uppercase tracking-[0.24em] text-slate-500">
              Lead score
            </p>
            <p className="mt-1 text-3xl font-semibold text-white">
              {lead.leadScore === null ? "Unknown" : `${lead.leadScore}/100`}
            </p>
          </div>
          <LeadScoreBadge label={lead.leadScoreLabel} score={lead.leadScore} />
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-400">
          {lead.leadScoreExplanation}
        </p>
      </div>

      {lead.contact.request === "requested" && <section aria-label="Installer follow-up request" className="mt-5 rounded-card border border-ridge bg-night/50 p-4">
        <h3 className="text-base font-semibold text-ink">Installer follow-up requested</h3>
        <InstallerConversationBrief brief={lead.installerBrief ?? null} />
        {lead.contact.preferredMethod === "Phone" && <p className="my-2 text-sm text-ink-muted">Preferred callback time: {lead.contact.callbackTime ?? "Not recorded"}</p>}
        {installerContactAction(lead) ? <InstallerContactLink lead={lead} /> :
          <p className="mt-1 text-sm text-ink-muted">No usable contact details for the requested method.</p>}
      </section>}
      <ReminderEditor key={lead.id} lead={lead} onSaved={onReminderSaved} />
      <ReportDeliveryDetail key={lead.id + ":" + lead.email} lead={lead} onAccepted={onReportAccepted} />
      <div className="mt-5 grid gap-3 text-sm md:grid-cols-2">
        <DetailRow label="Email" value={lead.email} />
        <DetailRow label="Phone" value={lead.phone} />
        <DetailRow label="Installer contact" value={CONTACT_REQUEST_LABELS[lead.contact.request]} />
        {lead.contact.request === "requested" && (
          <DetailRow label="Preferred installer contact method" value={lead.contact.preferredMethod ?? "Not recorded"} />
        )}
        <DetailRow
          label="Monthly bill"
          value={formatMoneyMaybe(lead.monthlyBill)}
        />
        <DetailRow
          label="Utility bill"
          value={
            lead.utilityBillUploaded ? "Uploaded for review" : "Not uploaded"
          }
        />
        <DetailRow
          label="Annual savings"
          value={formatMoneyMaybe(lead.annualSavings)}
        />
        <DetailRow
          label="System size"
          value={formatKwMaybe(lead.systemSizeKw)}
        />
        <DetailRow
          label="Panel count"
          value={
            lead.panelCount === null ? "Unknown" : `${lead.panelCount} panels`
          }
        />
        <DetailRow
          label="Selected panel"
          value={
            lead.selectedPanelBrand && lead.selectedPanelModel
              ? `${lead.selectedPanelBrand} ${lead.selectedPanelModel}${
                  lead.selectedPanelWatts ? ` ${lead.selectedPanelWatts}W` : ""
                }`
              : "Not captured"
          }
        />
        <DetailRow
          label="Inverter"
          value={formatInverterLabel(lead.selectedInverterType)}
        />
        <DetailRow
          label="Battery"
          value={
            lead.batteryAdded
              ? lead.batteryBrand && lead.batteryModel
                ? `${lead.batteryBrand} ${lead.batteryModel}${
                    lead.batteryCost !== null
                      ? ` - ${formatMoney(lead.batteryCost)}`
                      : ""
                  }`
                : "Added - details not captured"
              : "None"
          }
        />
        <DetailRow
          label="Referral code"
          value={lead.referralCode ?? "Not captured"}
        />
        <DetailRow label="Referred by" value={lead.referredBy ?? "Direct"} />
        <DetailRow label="Referrals made" value={`${lead.referralsMade}`} />
        <DetailRow
          label="Gross system cost"
          value={formatMoneyMaybe(lead.systemCostBeforeIncentives)}
        />
        <DetailRow
          label="Federal credit"
          value={formatMoneyMaybe(lead.federalTaxCredit)}
        />
        <DetailRow
          label="Net system cost"
          value={formatMoneyMaybe(lead.netSystemCost)}
        />
        <DetailRow
          label="Estimated Payback"
          value={formatYearsMaybe(lead.estimatedRoiYears)}
        />
        <DetailRow
          label="Energy offset"
          value={formatPctMaybe(lead.energyOffsetPct)}
        />
        <DetailRow
          label="CO2 offset"
          value={formatLbsMaybe(lead.co2OffsetLbs)}
        />
      </div>

      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        <StatusSelect
          disabled={isDeleting || isUpdating}
          value={lead.status}
          onChange={onStatusChange}
        />
        {pdfUnavailable ? (
          <div className="rounded-full border border-white/10 bg-slate-950/42 px-4 py-3 text-center text-sm font-semibold text-slate-500">
            PDF unavailable
          </div>
        ) : (
          <button
            type="button"
            onClick={onDownloadPdf}
            className={primaryButtonClass}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download PDF
          </button>
        )}
        {lead.utilityBillUploaded ? (
          utilityBillUnavailable ? (
            <div className="rounded-full border border-white/10 bg-slate-950/42 px-4 py-3 text-center text-sm font-semibold text-slate-500">
              Utility bill unavailable
            </div>
          ) : (
            <button
              type="button"
              onClick={onViewUtilityBill}
              className={successButtonClass}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              View Utility Bill
            </button>
          )
        ) : null}
        <a
          href={getSavedReportPath(lead.id)}
          target="_blank"
          rel="noreferrer"
          className={`${secondaryButtonClass} sm:col-span-2`}
        >
          Open Report
        </a>
        <button
          type="button"
          disabled={isDeleting || isUpdating}
          onClick={onDeleteLead}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-rose-300/25 bg-rose-300/10 px-4 py-3 text-sm font-semibold text-rose-100 transition hover:bg-rose-300/18 disabled:cursor-wait disabled:opacity-60 sm:col-span-2"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {isDeleting ? "Deleting lead..." : "Delete lead"}
        </button>
      </div>

      <div className="mt-6 rounded-[1.2rem] border border-white/8 bg-slate-950/38 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-300">
            Lead nurture
          </p>
          <SlidersHorizontal
            className="h-4 w-4 text-slate-500"
            aria-hidden="true"
          />
        </div>
        {followUps.length ? (
          <div className="mt-3 grid gap-2">
            {followUps.slice(0, 4).map((followUp) => {
              const needsReview =
                followUp.status === "failed" ||
                followUp.status === "needs_review" ||
                /not found|could not be verified/i.test(
                  followUp.deliveryMessage ?? "",
                );

              return (
                <div
                  key={followUp.id}
                  className={`rounded-[1rem] border px-3.5 py-3 text-xs text-slate-300 ${
                    needsReview
                      ? "border-amber-300/20 bg-amber-300/[0.06]"
                      : "border-white/8 bg-white/[0.035]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      {followUp.title}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[0.58rem] uppercase tracking-[0.14em] text-slate-400">
                        {formatFollowUpStatus(followUp.status)}
                      </span>
                      {lead.status !== "test-lead" &&
                      (followUp.status === "queued" ||
                        followUp.status === "scheduled") ? (
                        <button
                          type="button"
                          onClick={() => onSendFollowUpNow(followUp)}
                          className="inline-flex items-center gap-1 rounded-full border border-cyan-200/20 bg-cyan-300/10 px-2 py-0.5 text-[0.58rem] font-bold uppercase tracking-[0.12em] text-cyan-100 transition hover:bg-cyan-300/18"
                        >
                          <Send className="h-3 w-3" aria-hidden="true" />
                          Send now
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <p className="mt-1 line-clamp-2 text-slate-500">
                    {followUp.message}
                  </p>
                  {followUp.deliveryMessage ? (
                    <p
                      className={`mt-1 text-[0.65rem] ${
                        needsReview ? "text-amber-100" : "text-slate-500"
                      }`}
                      role={needsReview ? "alert" : undefined}
                    >
                      {followUp.deliveryMessage}
                    </p>
                  ) : null}
                  {needsReview ? (
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="mt-2 rounded-full border border-amber-200/20 bg-amber-200/10 px-2.5 py-1 text-[0.6rem] font-semibold text-amber-100 transition hover:bg-amber-200/20"
                    >
                      Refresh dashboard before retrying
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            title="No follow-ups scheduled yet."
            description="Create your first follow-up workflow."
          />
        )}
      </div>
    </section>
  );
}

function EmptyState({
  compact = false,
  description,
  title,
}: {
  compact?: boolean;
  description: string;
  title: string;
}) {
  return (
    <div
      className={`rounded-[1.2rem] border border-dashed border-white/12 bg-white/[0.035] text-center ${
        compact ? "mt-3 px-3 py-5" : "p-8"
      }`}
    >
      <div className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-cyan-300/10 text-cyan-200">
        <Search className="h-4 w-4" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-white">{title}</h3>
      <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function StageEmptyState() {
  return (
    <div className="rounded-[1rem] border border-dashed border-white/14 bg-white/[0.025] px-3 py-6 text-center">
      <div className="mx-auto grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-slate-500">
        <UserRound className="h-4 w-4" aria-hidden="true" />
      </div>
      <p className="mt-3 text-xs font-semibold text-slate-400">
        No leads in this stage.
      </p>
      <p className="mt-1 text-[0.68rem] leading-4 text-slate-600">
        Drag a lead here or use the dropdown.
      </p>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[0.8rem] border border-white/8 bg-slate-950/34 px-2.5 py-2">
      <p className="text-[0.55rem] font-semibold uppercase tracking-[0.16em] text-slate-500">
        {label}
      </p>
      <p className="mt-1 font-semibold text-white">{value}</p>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1rem] border border-white/8 bg-slate-950/34 px-3.5 py-3">
      <span className="block text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-slate-500">
        {label}
      </span>
      <span className="mt-1.5 block break-words text-left font-semibold text-white">
        {value}
      </span>
    </div>
  );
}

function StatusBadge({ status }: { status: DashboardLeadStatus }) {
  const color =
    status === "closed-won"
      ? "bg-emerald-300/16 text-emerald-100"
      : status === "closed-lost"
        ? "bg-rose-300/14 text-rose-100"
        : status === "quoted"
          ? "bg-amber-300/16 text-amber-100"
          : status === "contacted"
            ? "bg-sky-300/16 text-sky-100"
            : "bg-white/[0.08] text-slate-200";

  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] ${color}`}
    >
      {getStatusLabel(status)}
    </span>
  );
}

function LeadScoreBadge({
  label,
  score,
}: {
  label: LeadScoreLabel | null;
  score: number | null;
}) {
  if (label === null || score === null) {
    return (
      <span className="shrink-0 rounded-full border border-amber-300/20 bg-amber-300/10 px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] text-amber-100">
        Score unavailable
      </span>
    );
  }

  const color =
    label === "Premium Lead"
      ? "border-fuchsia-300/30 bg-fuchsia-300/18 text-fuchsia-50"
      : label === "Hot Lead"
        ? "border-rose-300/25 bg-rose-300/16 text-rose-50"
        : label === "Qualified Lead"
          ? "border-emerald-300/25 bg-emerald-300/16 text-emerald-50"
          : label === "Warm Lead"
            ? "border-amber-300/25 bg-amber-300/16 text-amber-50"
            : "border-slate-300/18 bg-white/[0.08] text-slate-200";

  return (
    <span
      className={`shrink-0 rounded-full border px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] ${color}`}
      title={`${score}/100`}
    >
      {label}
    </span>
  );
}

function BillVerifiedBadge() {
  return (
    <span className="shrink-0 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] text-emerald-100">
      Bill uploaded
    </span>
  );
}

function StatusSelect({
  disabled,
  onChange,
  value,
  ariaLabel = "Lead status",
}: {
  disabled?: boolean;
  onChange: (status: DashboardLeadStatus) => void;
  value: DashboardLeadStatus;
  ariaLabel?: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value as DashboardLeadStatus)}
      className="min-h-11 rounded-full border border-white/10 bg-slate-950/72 px-4 text-xs font-semibold text-white outline-none transition hover:border-cyan-300/35 disabled:opacity-60"
    >
      {statusColumns.map((column) => (
        <option key={column.id} value={column.id}>
          {column.label}
        </option>
      ))}
    </select>
  );
}

function Select({
  label,
  onChange,
  options,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ label: string; value: string }>;
  value: string;
}) {
  return (
    <label className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/10 bg-slate-950/55 px-4 text-xs font-semibold text-slate-300">
      <span className="text-slate-500">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-transparent text-white outline-none"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function getStatusLabel(status: DashboardLeadStatus) {
  return statusColumns.find((column) => column.id === status)?.label ?? "New";
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-US", {
    currency: "USD",
    maximumFractionDigits: 0,
    style: "currency",
  }).format(Number.isFinite(value) ? value : 0);
}

function formatMoneyMaybe(value: number | null) {
  return value === null ? "Unknown" : formatMoney(value);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatDecimal(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatYearsMaybe(value: number | null) {
  return value === null ? "Unknown" : `${formatDecimal(value)} yrs`;
}

function formatKwMaybe(value: number | null) {
  return value === null ? "Unknown" : `${formatDecimal(value)} kW`;
}

function formatPctMaybe(value: number | null) {
  return value === null ? "Unknown" : `${formatNumber(value)}%`;
}

function formatLbsMaybe(value: number | null) {
  return value === null ? "Unknown" : `${formatNumber(value)} lbs`;
}

function formatDateTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "recently";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Phoenix",
  }).format(date);
}

function formatDateTimeMaybe(value: string | null) {
  return value === null ? "Unknown" : formatDateTime(value);
}

function getDataQualityLabel(value: DashboardRecordDataQuality) {
  if (value === "complete") {
    return "Complete saved model";
  }

  if (value === "partial") {
    return "Partial / legacy fields";
  }

  return "Legacy record - model not captured";
}

function formatFollowUpStatus(status: DashboardCrmFollowUp["status"]) {
  if (status === "needs_review") {
    return "Needs review";
  }

  if (status === "processing") {
    return "Processing";
  }

  return status;
}

function formatInverterLabel(value: string | null) {
  if (value === "microinverters") {
    return "Microinverters";
  }

  if (value === "optimizers") {
    return "Power optimizers";
  }

  if (value === "string") {
    return "String inverter";
  }

  return "Not captured";
}

function formatPanelSelection(lead: DashboardCrmLead) {
  if (lead.selectedPanelBrand && lead.selectedPanelWatts) {
    return `${getShortPanelBrand(lead.selectedPanelBrand)} ${lead.selectedPanelWatts}W`;
  }

  if (lead.selectedPanelBrand && lead.selectedPanelModel) {
    return `${lead.selectedPanelBrand} ${lead.selectedPanelModel}`;
  }

  return "Not captured";
}

function buildPdfFilename(lead: DashboardCrmLead) {
  const safeName =
    formatName(lead.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "homeowner";
  const date = new Date().toISOString().slice(0, 10);

  return `solar-report-${safeName}-${date}.pdf`;
}
