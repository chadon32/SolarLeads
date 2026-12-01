"use client";

import type { MouseEvent, ReactNode } from "react";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CalendarClock,
  FileText,
  Eye,
  FileDown,
  Mail,
  MapPin,
  Phone,
  Save,
  Search,
  X,
} from "lucide-react";
import { formatDisplayAddress } from "@/lib/address-format";
import { matchesReportReference } from "@/lib/report-reference";
import { escapeDashboardCsvCell } from "@/lib/dashboard-data";
import { installerConversationQueue, installerSummary, installerWorklist, WORKLISTS, type InstallerStage, type InstallerWorklist } from "@/lib/installer-worklists";
import type { InstallerBrief } from "@/lib/installer-brief";
import { InstallerConversationBrief } from "./installer-conversation-brief";
import { LEAD_STATUS_OPTIONS, normalizeLeadStatus } from "@/lib/lead-status";
import type { LeadScoreLabel } from "@/lib/lead-scoring";
import { installerContactAction, type readDashboardContact } from "@/lib/dashboard-contact";
import { ReminderEditor } from "./dashboard-reminders";
import { installerReminderQueues, savedReminderLabel } from "@/lib/lead-reminder";
import { CALLBACK_WINDOWS, callbackWindow, installerCallbackPlan, type CallbackWindow } from "@/lib/installer-callbacks";

export type InstallerLeadStatus = InstallerStage;

export type InstallerFollowUpStatus =
  | "Not started"
  | "Report sent"
  | "First follow-up due"
  | "Contacted"
  | "Quote requested"
  | "Closed"
  | "Lost";

export type InstallerFollowUpStep = {
  channel: string;
  deliveryMessage: string | null;
  processedAt: string | null;
  scheduledFor: string;
  status: string;
  stepOrder: number;
  title: string;
};

type FollowUpAction =
  | "report-sent"
  | "contacted"
  | "quote-requested"
  | "closed"
  | "lost";

export type InstallerLead = {
  address: string;
  annualSavings: number;
  city: string;
  createdAt: string;
  email: string;
  energyOffsetPct: number;
  followUpStatus: string;
  followUpNotes: string;
  followUpSteps: InstallerFollowUpStep[];
  id: string;
  lastContactedAt: string | null;
  leadScore: number;
  leadScoreLabel: LeadScoreLabel;
  monthlyBill: number;
  name: string;
  notes: string;
  nextFollowUpAt?: string | null;
  contact: ReturnType<typeof readDashboardContact>;
  installerBrief: InstallerBrief | null;
  panelCount: number;
  pdfDownloaded: boolean;
  pdfGenerated: boolean;
  phone: string;
  roiYears: number;
  solarScore: number;
  status: InstallerLeadStatus;
  systemSizeKw: number;
  utilityBillUploaded: boolean;
};

type InstallerDashboardProps = {
  asOf: string;
  automationConnected: boolean;
  leads: InstallerLead[];
};

const statusOptions = LEAD_STATUS_OPTIONS.filter(option => option.id !== "test-lead")
  .map(option => ({ label: option.label, value: option.id }));

const leadScoreFilters = [
  { label: "All scores", value: "all" },
  { label: "Hot", value: "hot" },
  { label: "Warm", value: "warm" },
  { label: "Cold", value: "cold" },
] as const;

const savingsFilters = [
  { label: "Any savings", value: "all" },
  { label: "$0-$1.5K", value: "0-1500" },
  { label: "$1.5K-$3K", value: "1500-3000" },
  { label: "$3K+", value: "3000+" },
] as const;

const solarScoreFilters = [
  { label: "Any solar score", value: "all" },
  { label: "80-100", value: "80-100" },
  { label: "55-79", value: "55-79" },
  { label: "0-54", value: "0-54" },
] as const;

const dateFilters = [
  { label: "Any date", value: "all" },
  { label: "Today", value: "today" },
  { label: "Last 7 days", value: "7d" },
  { label: "Last 30 days", value: "30d" },
] as const;

function getReportViewerPath(leadId: string) {
  return `/report/${encodeURIComponent(leadId)}`;
}

function getDashboardAuthHeaders(
  headers: Record<string, string> = {}
): Record<string, string> {
  return headers;
}

export function InstallerDashboard({
  asOf,
  automationConnected,
  leads,
}: InstallerDashboardProps) {
  const [leadItems, setLeadItems] = useState(leads);
  const [worklist, setWorklist] = useState<InstallerWorklist>("requested");
  const [focus, setFocus] = useState<"all" | "notes" | "due" | "unscheduled" | "callbacks">("all");
  const [windowFilter, setWindowFilter] = useState<"all" | CallbackWindow>("all");
  const callbackPlan = useMemo(() => installerCallbackPlan(leadItems), [leadItems]);
  const [clock, setClock] = useState(asOf);
  useEffect(() => {
    const tick = () => { if (!document.hidden) setClock(new Date().toISOString()); };
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, []);
  const reminders = useMemo(() => installerReminderQueues(leadItems, clock), [leadItems, clock]);
  const dueRows = useMemo(() => new Map(reminders.due.map(item => [item.lead.id, item])), [reminders]);
  const dueLeads = useMemo(() => reminders.due.map(item => item.lead), [reminders]);
  const conversations = useMemo(() => installerConversationQueue(leadItems), [leadItems]);
  const stats = useMemo(() => installerSummary(leadItems), [leadItems]);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [leadScoreFilter, setLeadScoreFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [savingsFilter, setSavingsFilter] = useState("all");
  const [solarScoreFilter, setSolarScoreFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [savingNotesIds, setSavingNotesIds] = useState<Set<string>>(
    () => new Set()
  );
  const [savingFollowUpIds, setSavingFollowUpIds] = useState<Set<string>>(
    () => new Set()
  );
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [followUpNoteDrafts, setFollowUpNoteDrafts] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState("");
  const deferredSearch = useDeferredValue(search);

  const cities = useMemo(
    () =>
      Array.from(new Set(leadItems.map((lead) => lead.city).filter(Boolean)))
        .sort((a, b) => a.localeCompare(b)),
    [leadItems]
  );

  const focusedLeads = worklist !== "requested" || focus === "all" ? leadItems : focus === "notes" ? conversations :
    focus === "callbacks" ? (windowFilter === "all" ? callbackPlan.all : callbackPlan.byWindow[windowFilter]) :
    focus === "unscheduled" ? reminders.unscheduled : dueLeads;
  const focusedTotal = focus === "all" || worklist !== "requested" ? stats.counts[worklist] : focusedLeads.length;
  const filteredLeads = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();

    return focusedLeads.filter((lead) => {
      if (installerWorklist(lead) !== worklist) return false;
      if (
        query && !matchesReportReference(lead.id, query) &&
        ![lead.name, lead.email, lead.phone, lead.address, lead.city]
          .join(" ")
          .toLowerCase()
          .includes(query)
      ) {
        return false;
      }

      if (leadScoreFilter !== "all" && getLeadScoreTier(lead) !== leadScoreFilter) {
        return false;
      }

      if (cityFilter !== "all" && lead.city !== cityFilter) {
        return false;
      }

      if (!matchesSavingsRange(lead.annualSavings, savingsFilter)) {
        return false;
      }

      if (!matchesSolarScoreRange(lead.solarScore, solarScoreFilter)) {
        return false;
      }

      if (statusFilter !== "all" && lead.status !== statusFilter) {
        return false;
      }

      if (!matchesDateRange(lead.createdAt, dateFilter)) {
        return false;
      }

      return true;
    });
  }, [
    cityFilter,
    dateFilter,
    deferredSearch,
    focusedLeads,
    leadScoreFilter,
    savingsFilter,
    solarScoreFilter,
    statusFilter,
    worklist,
  ]);

  const selectedLead = leadItems.find((lead) => lead.id === selectedLeadId);

  function resetFilters() {
    setFocus("all");
    setWindowFilter("all");
    setSearch("");
    setLeadScoreFilter("all");
    setCityFilter("all");
    setSavingsFilter("all");
    setSolarScoreFilter("all");
    setStatusFilter("all");
    setDateFilter("all");
  }

  const updateStatus = async (
    lead: InstallerLead,
    status: InstallerLeadStatus
  ) => {
    const previous = lead.status;
    setActionError("");
    setLeadItems((current) =>
      current.map((item) => (item.id === lead.id ? { ...item, status } : item))
    );

    try {
      const response = await fetch("/api/leads/status", {
        credentials: "same-origin",
        method: "PATCH",
        headers: getDashboardAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ leadId: lead.id, status }),
      });

      if (!response.ok) {
        throw new Error("Status update failed");
      }
    } catch (error) {
      setLeadItems((current) =>
        current.map((item) =>
          item.id === lead.id ? { ...item, status: previous } : item
        )
      );
      setActionError(
        error instanceof Error ? error.message : "Unable to update status."
      );
    }
  };

  const saveNotes = async (lead: InstallerLead) => {
    const notes = noteDrafts[lead.id] ?? lead.notes;
    setActionError("");

    setSavingNotesIds((current) => new Set(current).add(lead.id));

    try {
      const response = await fetch("/api/leads/notes", {
        credentials: "same-origin",
        method: "PATCH",
        headers: getDashboardAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ leadId: lead.id, notes }),
      });

      if (!response.ok) {
        throw new Error("Note save failed");
      }

      setLeadItems((current) =>
        current.map((item) => (item.id === lead.id ? { ...item, notes } : item))
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Unable to save notes."
      );
    } finally {
      setSavingNotesIds((current) => {
        const next = new Set(current);
        next.delete(lead.id);
        return next;
      });
    }
  };

  const updateFollowUp = async (
    lead: InstallerLead,
    action: FollowUpAction,
  ) => {
    setActionError("");
    const followUpNotes = followUpNoteDrafts[lead.id] ?? lead.followUpNotes;

    setSavingFollowUpIds((current) => new Set(current).add(lead.id));

    try {
      const response = await fetch("/api/leads/follow-up", {
        credentials: "same-origin",
        method: "PATCH",
        headers: getDashboardAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          action,
          followUpNotes,
          leadId: lead.id,
        }),
      });

      if (!response.ok) {
        throw new Error("Follow-up update failed");
      }

      const payload = (await response.json().catch(() => ({}))) as {
        lead?: {
          followUpNotes?: string;
          followUpStatus?: InstallerFollowUpStatus;
          lastContactedAt?: string | null;
          nextFollowUpAt?: string | null;
          status?: string | null;
        };
      };
      if (!payload.lead) throw new Error("Refresh the workspace to check the saved update.");
      const nextStatus = normalizeLeadStatus(payload.lead.status);

      setLeadItems((current) =>
        current.map((item) =>
          item.id === lead.id
            ? {
                ...item,
                followUpNotes: payload.lead?.followUpNotes ?? followUpNotes,
                followUpStatus: payload.lead?.followUpStatus ?? item.followUpStatus,
                lastContactedAt: payload.lead?.lastContactedAt ?? item.lastContactedAt,
                nextFollowUpAt: action === "closed" || action === "lost" ? null : item.nextFollowUpAt,
                status: nextStatus ?? item.status,
              }
            : item
        )
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Unable to update follow-up."
      );
    } finally {
      setSavingFollowUpIds((current) => {
        const next = new Set(current);
        next.delete(lead.id);
        return next;
      });
    }
  };

  const exportCsv = () => {
    const callList = worklist === "requested" && focus === "callbacks";
    const rows = callList ? [
      ["name", "phone", "preferred_callback_window", "status", "last_contacted_at", "team_reminder_at"],
      ...filteredLeads.map(lead => [
        lead.name, lead.phone, callbackWindow(lead.contact.callbackTime), getStatusLabel(lead.status),
        lead.lastContactedAt ?? "", lead.nextFollowUpAt ?? "",
      ]),
    ] : [
      [
        "name",
        "address",
        "city",
        "phone",
        "email",
        "lead_score",
        "lead_score_label",
        "utility_bill_uploaded",
        "solar_score",
        "annual_savings",
        "system_size_kw",
        "status",
        "follow_up_status",
        "last_contacted_at",
        "next_follow_up_at",
        "worklist",
        "preferred_contact_method",
        "preferred_callback_window",
        "created_at",
      ],
      ...filteredLeads.map((lead) => [
        lead.name,
        formatDisplayAddress(lead.address),
        lead.city,
        worklist === "requested" ? lead.phone : "",
        worklist === "requested" ? lead.email : "",
        String(lead.leadScore),
        lead.leadScoreLabel,
        lead.utilityBillUploaded ? "Yes" : "No",
        String(lead.solarScore),
        String(Math.round(lead.annualSavings)),
        String(lead.systemSizeKw),
        getStatusLabel(lead.status),
        lead.followUpStatus,
        lead.lastContactedAt ?? "",
        lead.nextFollowUpAt ?? "",
        WORKLISTS[installerWorklist(lead)].label,
        worklist === "requested" ? lead.contact.preferredMethod ?? "" : "",
        worklist === "requested" && lead.contact.preferredMethod === "Phone" ? lead.contact.callbackTime ?? "" : "",
        lead.createdAt,
      ]),
    ];
    const csv = rows.map((row) => row.map(escapeDashboardCsvCell).join(",")).join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = callList ? "installer-callbacks.csv" : `installer-${worklist}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(25,72,108,0.24),_transparent_34%),linear-gradient(180deg,#05070d_0%,#07111d_68%,#06070b_100%)] px-4 py-5 text-slate-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[92rem] space-y-4">
        <header className="flex flex-col justify-between gap-3 rounded-[1.4rem] border border-white/10 bg-white/[0.045] px-4 py-4 shadow-[0_18px_70px_rgba(2,8,20,0.28)] backdrop-blur-xl lg:flex-row lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.32em] text-cyan-300">
              Installer dashboard
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
              Solar lead command center
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">
              Prioritize high-intent homeowners, download reports, and move leads through the installer pipeline.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-3 py-2 text-xs font-semibold ${
                automationConnected
                  ? "border-emerald-300/18 bg-emerald-300/10 text-emerald-100"
                  : "border-amber-300/18 bg-amber-300/10 text-amber-100"
              }`}
            >
              {automationConnected
                ? "Automation connected"
                : "Automation not connected yet"}
            </span>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!filteredLeads.length || search !== deferredSearch}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/[0.1]"
            >
              <FileDown className="h-4 w-4" aria-hidden="true" />
              {focus === "callbacks" ? "Export call list" : "Export CSV"}
            </button>
            <a
              href="/dashboard"
              className="inline-flex items-center rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100"
            >
              Main dashboard
            </a>
          </div>
        </header>

        {actionError ? (
          <p
            role="alert"
            aria-live="polite"
            className="rounded-[1rem] border border-rose-300/20 bg-rose-300/10 px-4 py-3 text-sm text-rose-100"
          >
            {actionError}
          </p>
        ) : null}

        <section aria-label="Installer pipeline" className="space-y-2">
          <h2 className="text-lg font-semibold text-white">Installer pipeline</h2>
          <p className="text-sm text-slate-300">Only confirmed installer requests in the latest 250 records count here. Worklist filters do not change these totals.</p>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-6">
            <KpiCard label="Installer requests" value={formatNumber(stats.counts.requested)} />
            <KpiCard label="Open requests" value={formatNumber(stats.open)} />
            <KpiCard label="Closed won" value={formatNumber(stats.won)} />
            <KpiCard label="Hot requests" value={formatNumber(stats.hot)} tone="hot" />
            <KpiCard label="Reports generated" value={formatNumber(stats.reports)} />
            <KpiCard label="PDFs accessed" value={formatNumber(stats.downloads)} />
          </div>
        </section>

        <section className="rounded-[1.4rem] border border-white/10 bg-white/[0.045] p-3 shadow-[0_18px_70px_rgba(2,8,20,0.28)] backdrop-blur-xl">
          <div className="mb-3 grid gap-3 border-b border-white/10 pb-3 sm:grid-cols-[minmax(13rem,18rem)_1fr] sm:items-center">
            <FilterSelect label="Installer worklist" value={worklist}
              onChange={value => { if (Object.hasOwn(WORKLISTS, value)) { setWorklist(value as InstallerWorklist); resetFilters(); } }}
              options={Object.entries(WORKLISTS).map(([key, item]) => ({
                value: key, label: item.label + " (" + stats.counts[key as InstallerWorklist] + ")",
              }))} />
            <p className="text-sm leading-6 text-slate-300" role="status">
              {WORKLISTS[worklist].description} Showing {filteredLeads.length} of {focusedTotal}.
            </p>
          </div>
          {worklist === "requested" && <div role="group" aria-label="Focus on open installer requests" className="mb-3 flex flex-wrap items-center gap-2">
            {([
              ["notes", "Open requests with homeowner notes", conversations.length],
              ["due", "Reminders due by tonight", reminders.due.length],
              ["unscheduled", "No reminder set", reminders.unscheduled.length],
              ["callbacks", "Phone callbacks", callbackPlan.all.length],
            ] as const).map(([key, label, count]) => <button key={key} type="button" aria-pressed={focus === key} aria-controls="installer-records"
              onClick={() => { setWindowFilter("all"); setFocus(current => current === key ? "all" : key); }}
              className="min-h-11 rounded-full border border-white/15 px-4 text-sm font-semibold text-slate-200 hover:border-cyan-200 focus-visible:outline-cyan-200 aria-pressed:border-cyan-200 aria-pressed:bg-cyan-100 aria-pressed:text-slate-950">
              {label} ({count})
            </button>)}
            {focus === "notes" && <p className="basis-full text-xs leading-5 text-slate-300">Oldest submissions first. A note does not mean a reply is overdue.</p>}
            {focus === "callbacks" && <div className="flex basis-full flex-wrap items-center gap-3 rounded-xl border border-cyan-200/15 bg-slate-950/35 p-3">
              <FilterSelect label="Preferred callback window" value={windowFilter}
                onChange={value => setWindowFilter(CALLBACK_WINDOWS.find(item => item === value) ?? "all")}
                options={[
                  { value: "all", label: "All windows (" + callbackPlan.all.length + ")" },
                  ...CALLBACK_WINDOWS.map(value => ({ value, label: value + " (" + callbackPlan.byWindow[value].length + ")" })),
                ]} />
              <p className="max-w-xl text-sm leading-6 text-slate-300">Open requests with a phone preference and a usable callback number, oldest first. These are preferences, not booked appointments. Check the contact history before calling.</p>
            </div>}
            {focus === "due" && <p className="basis-full text-xs leading-5 text-slate-300">Overdue reminders and those due before midnight in Phoenix, earliest first. These are team tasks, not appointments.</p>}
            {focus === "unscheduled" && <p className="basis-full text-xs leading-5 text-slate-300">Open requests with no saved team reminder, oldest submission first. Open a record to schedule one.</p>}
            {(focus === "due" || focus === "unscheduled") && reminders.unavailable > 0 &&
              <p className="basis-full text-xs text-amber-100">Open requests excluded because their reminder data is unavailable: {reminders.unavailable}.</p>}
          </div>}
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-[minmax(16rem,1.4fr)_repeat(6,minmax(8rem,1fr))]">
            <label className="col-span-2 flex min-h-11 items-center gap-2 rounded-full border border-white/10 bg-slate-950/55 px-3 text-sm text-slate-300 xl:col-span-1">
              <Search className="h-4 w-4 text-cyan-200" aria-hidden="true" />
              <input
                aria-label="Search records"
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search leads or report ID"
                className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-slate-500"
              />
            </label>
            <FilterSelect
              label="Lead score"
              onChange={setLeadScoreFilter}
              options={leadScoreFilters}
              value={leadScoreFilter}
            />
            <FilterSelect
              label="City"
              onChange={setCityFilter}
              options={[
                { label: "All cities", value: "all" },
                ...cities.map((city) => ({ label: city, value: city })),
              ]}
              value={cityFilter}
            />
            <FilterSelect
              label="Savings"
              onChange={setSavingsFilter}
              options={savingsFilters}
              value={savingsFilter}
            />
            <FilterSelect
              label="Solar score"
              onChange={setSolarScoreFilter}
              options={solarScoreFilters}
              value={solarScoreFilter}
            />
            <FilterSelect
              label="Status"
              onChange={setStatusFilter}
              options={[
                { label: "All status", value: "all" },
                ...statusOptions.map((status) => ({
                  label: status.label,
                  value: status.value,
                })),
              ]}
              value={statusFilter}
            />
            <FilterSelect
              label="Date"
              onChange={setDateFilter}
              options={dateFilters}
              value={dateFilter}
            />
          </div>

          <div className="mt-3 overflow-x-auto rounded-[1.05rem] border border-white/8">
            <table id="installer-records" aria-label="Installer records" className="w-full border-collapse text-left text-sm md:min-w-[98rem] max-md:[&_th:not([data-compact])]:hidden max-md:[&_td:not([data-compact])]:hidden">
              <thead className="bg-slate-950/72 text-[0.64rem] font-semibold uppercase tracking-[0.18em] text-slate-400">
                <tr>
                  {[
                    "Name",
                    "Address",
                    "City",
                    "Phone",
                    "Email",
                    "Lead score",
                    "Solar score",
                    "Annual savings",
                    "System size",
                    "Status",
                    "Follow-up",
                    "Next follow-up",
                    "Date created",
                    "Actions",
                  ].map((header) => (
                    <th key={header} scope="col" data-compact={["Name", "Status", "Actions"].includes(header) ? "" : undefined} className="px-2 py-3 md:px-3">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredLeads.map((lead) => (
                  <tr
                    key={lead.id}
                    onClick={() => setSelectedLeadId(lead.id)}
                    className="cursor-pointer bg-white/[0.025] transition hover:bg-cyan-300/8"
                  >
                    <td data-compact="" className="px-2 py-3 font-semibold text-white [overflow-wrap:anywhere] md:px-3">{lead.name}
                      {focus === "callbacks" && <span className="mt-1 block text-xs font-normal text-cyan-100">
                        {lead.contact.callbackTime ? "Prefers: " + lead.contact.callbackTime : "No callback window recorded"}
                        {lead.lastContactedAt ? " / Last contacted: " + formatOptionalDate(lead.lastContactedAt) : ""}
                      </span>}
                      {focus === "due" && <span className="mt-1 block text-xs font-normal text-cyan-100">
                        {dueRows.get(lead.id)?.group} · {savedReminderLabel(lead.nextFollowUpAt)}
                      </span>}
                    </td>
                    <td className="max-w-[18rem] truncate px-3 py-3 text-slate-300">
                      {formatDisplayAddress(lead.address)}
                    </td>
                    <td className="px-3 py-3 text-slate-300">{lead.city}</td>
                    <td className="px-3 py-3 text-slate-300">{lead.phone}</td>
                    <td className="max-w-[14rem] truncate px-3 py-3 text-slate-300">
                      {lead.email}
                    </td>
                    <td className="px-3 py-3">
                      <LeadScoreBadge label={lead.leadScoreLabel} score={lead.leadScore} />
                      {lead.utilityBillUploaded ? (
                        <div className="mt-1">
                          <BillVerifiedBadge />
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 font-semibold text-white">
                      {lead.solarScore}/100
                    </td>
                    <td className="px-3 py-3 font-semibold text-white">
                      {formatMoney(lead.annualSavings)}
                    </td>
                    <td className="px-3 py-3 text-slate-300">
                      {formatDecimal(lead.systemSizeKw)} kW
                    </td>
                    <td data-compact="" className="px-1 py-3 md:px-3">
                      <StatusBadge status={lead.status} />
                    </td>
                    <td className="px-3 py-3">
                      <FollowUpStatusBadge status={lead.followUpStatus} />
                    </td>
                    <td className="px-3 py-3 text-slate-400">
                      {savedReminderLabel(lead.nextFollowUpAt)}
                    </td>
                    <td className="px-3 py-3 text-slate-400">
                      {formatDate(lead.createdAt)}
                    </td>
                    <td data-compact="" className="px-1 py-3 md:px-3">
                      <div className="flex items-center gap-1.5">
                        <IconButton
                          label="View lead"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedLeadId(lead.id);
                          }}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        </IconButton>
                        <a href={getReportViewerPath(lead.id)} onClick={event => event.stopPropagation()}
                          className="grid size-11 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-slate-300 hover:text-white"
                          title="Open report" aria-label="Open report">
                          <FileText className="h-4 w-4" aria-hidden="true" />
                        </a>
                        {worklist === "requested" && lead.status !== "closed-won" && lead.status !== "closed-lost" && <>
                        <CompactStatusButton
                          label="Contacted"
                          onClick={(event) => {
                            event.stopPropagation();
                            void updateStatus(lead, "contacted");
                          }}
                        />
                        <CompactStatusButton
                          label="Quote"
                          onClick={(event) => {
                            event.stopPropagation();
                            void updateStatus(lead, "quoted");
                          }}
                        />
                        <CompactStatusButton
                          label="Closed"
                          onClick={(event) => {
                            event.stopPropagation();
                            void updateStatus(lead, "closed-won");
                          }}
                        />
                        </>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filteredLeads.length ? (
              <div className="grid min-h-52 place-items-center bg-slate-950/38 px-6 py-12 text-center">
                <div>
                  <p className="text-lg font-semibold text-white">
                    {focus === "notes" && !focusedTotal ? "No open installer requests have a homeowner note yet." :
                      focus === "callbacks" && !focusedTotal ? (callbackPlan.all.length ? "No phone callbacks in this window." : "No open requests with a usable callback number and phone opt-in.") :
                      focus === "due" && !focusedTotal ? "No known reminders due by tonight." :
                      focus === "unscheduled" && !focusedTotal ? "No requests to schedule among the open records with available reminder data." :
                      stats.counts[worklist] ? "No records match these filters." : "No records in this worklist yet."}
                  </p>
                  {stats.counts[worklist] > 0 && <button type="button" onClick={resetFilters}
                    className="mt-2 rounded-full border border-white/20 px-4 py-2 text-cyan-200">Clear filters</button>}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {selectedLead ? (
        <LeadDrawer
          automationConnected={automationConnected}
          followUpNoteDraft={
            followUpNoteDrafts[selectedLead.id] ?? selectedLead.followUpNotes
          }
          lead={selectedLead}
          noteDraft={noteDrafts[selectedLead.id] ?? selectedLead.notes}
          onClose={() => setSelectedLeadId(null)}
          onFollowUpAction={action => void updateFollowUp(selectedLead, action)}
          onReminderSaved={(id, at) => setLeadItems(items =>
            items.map(item => item.id === id ? { ...item, nextFollowUpAt: at } : item))}
          onFollowUpNoteChange={(notes) =>
            setFollowUpNoteDrafts((current) => ({
              ...current,
              [selectedLead.id]: notes,
            }))
          }
          onNoteChange={(notes) =>
            setNoteDrafts((current) => ({ ...current, [selectedLead.id]: notes }))
          }
          onSaveNotes={() => void saveNotes(selectedLead)}
          onStatusChange={(status) => void updateStatus(selectedLead, status)}
          savingFollowUp={savingFollowUpIds.has(selectedLead.id)}
          savingNotes={savingNotesIds.has(selectedLead.id)}
        />
      ) : null}
    </main>
  );
}

function LeadDrawer({
  automationConnected,
  followUpNoteDraft,
  lead,
  noteDraft,
  onClose,
  onFollowUpAction,
  onReminderSaved,
  onFollowUpNoteChange,
  onNoteChange,
  onSaveNotes,
  onStatusChange,
  savingFollowUp,
  savingNotes,
}: {
  automationConnected: boolean;
  followUpNoteDraft: string;
  lead: InstallerLead;
  noteDraft: string;
  onClose: () => void;
  onFollowUpAction: (action: FollowUpAction) => void;
  onReminderSaved: (id: string, at: string | null) => void;
  onFollowUpNoteChange: (notes: string) => void;
  onNoteChange: (notes: string) => void;
  onSaveNotes: () => void;
  onStatusChange: (status: InstallerLeadStatus) => void;
  savingFollowUp: boolean;
  savingNotes: boolean;
}) {
  const group = installerWorklist(lead);
  const contactAction = group === "requested" && lead.status !== "closed-won" && lead.status !== "closed-lost" ? installerContactAction(lead) : null;
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={dialogRef} aria-labelledby="installer-lead-heading"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0 text-white backdrop:bg-black/45 backdrop:backdrop-blur-sm">
      <aside className="ml-auto flex h-full w-full max-w-[30rem] flex-col border-l border-white/10 bg-[#08111d]/96 shadow-[-24px_0_80px_rgba(0,0,0,0.38)]">
        <div className="border-b border-white/10 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-cyan-300">
                Lead detail
              </p>
              <h2 id="installer-lead-heading" className="mt-2 text-2xl font-semibold tracking-tight text-white">
                {lead.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-slate-300 transition hover:bg-white/[0.1] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Close</span>
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <LeadScoreBadge label={lead.leadScoreLabel} score={lead.leadScore} />
            {lead.utilityBillUploaded ? <BillVerifiedBadge /> : null}
            <StatusBadge status={lead.status} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <section className="grid gap-3 rounded-[1.15rem] border border-white/10 bg-white/[0.04] p-4">
            <p className="text-sm font-semibold text-cyan-200">{WORKLISTS[group].label}</p>
            <p className="text-sm leading-6 text-slate-300">{WORKLISTS[group].description}</p>
            {group === "requested" && <InstallerConversationBrief brief={lead.installerBrief} />}
            <p className="text-xs text-slate-300">Submitted {formatDate(lead.createdAt)}</p>
            {group === "requested" && <p className="text-sm text-slate-300">Preferred contact: {lead.contact.preferredMethod ?? "Not recorded"}{lead.contact.callbackTime ? " / " + lead.contact.callbackTime : ""}</p>}
            {contactAction && <a href={contactAction.href} className="w-fit rounded-full bg-cyan-100 px-4 py-3 text-sm font-semibold text-slate-950">{contactAction.label}</a>}
            <InfoLine icon={<Phone className="h-4 w-4" />} label="Phone" value={lead.phone} />
            <InfoLine icon={<Mail className="h-4 w-4" />} label="Email" value={lead.email} />
            <InfoLine
              icon={<MapPin className="h-4 w-4" />}
              label="Address"
              value={formatDisplayAddress(lead.address)}
            />
          </section>

          <section className="mt-4 grid grid-cols-2 gap-3">
            <DrawerMetric label="Roof score" value={`${lead.solarScore}/100`} />
            <DrawerMetric
              label="Utility bill"
              value={lead.utilityBillUploaded ? "Bill verified" : "Not uploaded"}
            />
            <DrawerMetric label="Panels" value={formatNumber(lead.panelCount)} />
            <DrawerMetric label="Savings" value={formatMoney(lead.annualSavings)} />
            <DrawerMetric label="System" value={`${formatDecimal(lead.systemSizeKw)} kW`} />
            <DrawerMetric label="Energy offset" value={`${formatNumber(lead.energyOffsetPct)}%`} />
            <DrawerMetric label="Payback" value={`${formatDecimal(lead.roiYears)} yrs`} />
          </section>

          <section className="mt-4 rounded-[1.15rem] border border-white/10 bg-white/[0.04] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
                  Report
                </p>
                <p className="mt-1 text-sm text-slate-300">
                  {lead.pdfDownloaded ? "PDF access recorded" : lead.pdfGenerated ? "PDF generated" : "No PDF generation recorded"}
                </p>
              </div>
              <a href={getReportViewerPath(lead.id)} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-100">
                <FileText className="h-4 w-4" aria-hidden="true" /> Open report
              </a>
            </div>
          </section>

          {group === "requested" && lead.status !== "unrecorded" && lead.status !== "closed-won" && lead.status !== "closed-lost" && (
          <section className="mt-4 rounded-[1.15rem] border border-white/10 bg-white/[0.04] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
                  Follow-up tracking
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <FollowUpStatusBadge status={lead.followUpStatus} />
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] ${
                      automationConnected
                        ? "border-emerald-300/20 bg-emerald-300/12 text-emerald-100"
                        : "border-amber-300/20 bg-amber-300/12 text-amber-100"
                    }`}
                  >
                    {automationConnected
                      ? "Automation connected"
                      : "Automation not connected yet"}
                  </span>
                </div>
              </div>
              <CalendarClock className="h-5 w-5 text-cyan-200" aria-hidden="true" />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <DrawerMetric
                label="Last contacted"
                value={formatOptionalDate(lead.lastContactedAt)}
              />
              <DrawerMetric
                label="Next follow-up"
                value={savedReminderLabel(lead.nextFollowUpAt)}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <FollowUpActionButton
                disabled={savingFollowUp}
                label="Mark report sent"
                onClick={() => onFollowUpAction("report-sent")}
              />
              <FollowUpActionButton
                disabled={savingFollowUp}
                label="Mark contacted"
                onClick={() => onFollowUpAction("contacted")}
              />
              <FollowUpActionButton
                disabled={savingFollowUp}
                label="Mark quote requested"
                onClick={() => onFollowUpAction("quote-requested")}
              />
              <FollowUpActionButton
                disabled={savingFollowUp}
                label="Mark closed"
                onClick={() => onFollowUpAction("closed")}
              />
              <FollowUpActionButton
                disabled={savingFollowUp}
                label="Mark lost"
                onClick={() => onFollowUpAction("lost")}
              />
            </div>

            <ReminderEditor key={lead.id} lead={{ ...lead, status: lead.status }} onSaved={onReminderSaved} />

            <label className="mt-4 block">
              <span className="text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-slate-500">
                Follow-up notes
              </span>
              <textarea
                value={followUpNoteDraft}
                onChange={(event) => onFollowUpNoteChange(event.target.value)}
                placeholder="Add follow-up context, timing preference, objections, or call result..."
                className="mt-2 min-h-24 w-full resize-y rounded-[1rem] border border-white/10 bg-slate-950/48 px-3 py-3 text-sm leading-6 text-white outline-none placeholder:text-slate-600 focus:border-cyan-300/35"
              />
            </label>

            <div className="mt-4 rounded-[1rem] border border-cyan-300/12 bg-cyan-300/[0.055] p-3">
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-cyan-200">
                Recommended sequence
              </p>
              <div className="mt-3 grid gap-2">
                {getRecommendedSequence(lead).map((step) => (
                  <div
                    key={step.stepOrder}
                    className="flex items-center justify-between gap-3 rounded-[0.85rem] border border-white/8 bg-slate-950/30 px-3 py-2"
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">
                        {step.stepOrder}. {step.title}
                      </p>
                      <p className="mt-0.5 text-[0.68rem] text-slate-500">
                        {step.timing}
                      </p>
                    </div>
                    <span className="rounded-full bg-white/[0.08] px-2 py-1 text-[0.56rem] font-bold uppercase tracking-[0.12em] text-slate-300">
                      {step.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          )}

          {group === "requested" && <section className="mt-4 rounded-[1.15rem] border border-white/10 bg-white/[0.04] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
              Status controls
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {statusOptions.map((status) => (
                <button
                  key={status.value}
                  type="button"
                  onClick={() => onStatusChange(status.value)}
                  className={`rounded-full border px-3 py-2 text-xs font-semibold transition ${
                    lead.status === status.value
                      ? "border-cyan-300/35 bg-cyan-300/14 text-cyan-100"
                      : "border-white/10 bg-slate-950/38 text-slate-300 hover:bg-white/[0.06]"
                  }`}
                >
                  {status.label}
                </button>
              ))}
            </div>
          </section>}

          <section className="mt-4 rounded-[1.15rem] border border-white/10 bg-white/[0.04] p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
                Notes
              </p>
              <button
                type="button"
                onClick={onSaveNotes}
                disabled={savingNotes}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/[0.1] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {savingNotes ? "Saving" : "Save"}
              </button>
            </div>
            <textarea
              value={noteDraft}
              onChange={(event) => onNoteChange(event.target.value)}
              placeholder="Add installer notes, call outcome, objections, or next steps..."
              className="mt-3 min-h-36 w-full resize-y rounded-[1rem] border border-white/10 bg-slate-950/48 px-3 py-3 text-sm leading-6 text-white outline-none placeholder:text-slate-600 focus:border-cyan-300/35"
            />
          </section>
        </div>
      </aside>
    </dialog>
  );
}

function KpiCard({
  label,
  tone,
  value,
}: {
  label: string;
  tone?: "hot";
  value: string;
}) {
  return (
    <article className="rounded-[1.1rem] border border-white/10 bg-white/[0.045] p-4 shadow-[0_14px_45px_rgba(2,8,20,0.2)] backdrop-blur-xl">
      <p className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-slate-400">
        {label}
      </p>
      <p className={`mt-2 text-2xl font-semibold tracking-tight ${tone === "hot" ? "text-rose-100" : "text-white"}`}>
        {value}
      </p>
    </article>
  );
}

function FilterSelect({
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
    <label className="grid gap-1 rounded-[0.95rem] border border-white/10 bg-slate-950/55 px-3 py-2">
      <span className="text-[0.58rem] font-semibold uppercase tracking-[0.18em] text-slate-500">
        {label}
      </span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-transparent text-xs font-semibold text-white outline-none"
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

function IconButton({
  children,
  disabled,
  label,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.06] text-slate-300 transition hover:bg-white/[0.1] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
      title={label}
    >
      {children}
      <span className="sr-only">{label}</span>
    </button>
  );
}

function CompactStatusButton({
  label,
  onClick,
}: {
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="hidden rounded-full border border-white/10 bg-white/[0.045] px-2.5 py-1.5 text-[0.62rem] font-semibold text-slate-300 transition hover:bg-cyan-300/12 hover:text-cyan-100 md:inline-flex"
    >
      {label}
    </button>
  );
}

function FollowUpActionButton({
  disabled,
  label,
  onClick,
}: {
  disabled?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-full border border-white/10 bg-slate-950/38 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-cyan-300/25 hover:bg-cyan-300/10 hover:text-cyan-100 disabled:cursor-not-allowed disabled:opacity-55"
    >
      {label}
    </button>
  );
}

function LeadScoreBadge({
  label,
  score,
}: {
  label: LeadScoreLabel;
  score: number;
}) {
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
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] ${color}`}
      title={`${score}/100`}
    >
      {score} - {label}
    </span>
  );
}

function BillVerifiedBadge() {
  return (
    <span className="inline-flex whitespace-nowrap rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] text-emerald-100">
      Bill verified
    </span>
  );
}

function StatusBadge({ status }: { status: InstallerLeadStatus }) {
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
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] ${color}`}>
      {getStatusLabel(status)}
    </span>
  );
}

function FollowUpStatusBadge({ status }: { status: string }) {
  const normalized = normalizeFollowUpStatus(status);
  const color =
    normalized === "Closed"
      ? "border-emerald-300/22 bg-emerald-300/14 text-emerald-100"
      : normalized === "Lost"
        ? "border-rose-300/22 bg-rose-300/14 text-rose-100"
        : normalized === "Quote requested"
          ? "border-amber-300/24 bg-amber-300/14 text-amber-100"
          : normalized === "Contacted"
            ? "border-sky-300/22 bg-sky-300/14 text-sky-100"
            : normalized === "First follow-up due"
              ? "border-cyan-300/22 bg-cyan-300/12 text-cyan-100"
              : normalized === "Report sent"
                ? "border-violet-300/22 bg-violet-300/12 text-violet-100"
                : "border-white/10 bg-white/[0.07] text-slate-200";

  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[0.58rem] font-bold uppercase tracking-[0.14em] ${color}`}>
      {normalized}
    </span>
  );
}

function InfoLine({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex gap-3 text-sm">
      <span className="mt-0.5 text-cyan-200">{icon}</span>
      <div className="min-w-0">
        <p className="text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-slate-500">
          {label}
        </p>
        <p className="mt-1 break-words font-semibold text-white">{value}</p>
      </div>
    </div>
  );
}

function DrawerMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[0.95rem] border border-white/10 bg-slate-950/38 p-3">
      <p className="text-[0.58rem] font-semibold uppercase tracking-[0.18em] text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold text-white">{value}</p>
    </div>
  );
}

function matchesSavingsRange(value: number, range: string) {
  if (range === "0-1500") return value < 1500;
  if (range === "1500-3000") return value >= 1500 && value < 3000;
  if (range === "3000+") return value >= 3000;
  return true;
}

function matchesSolarScoreRange(value: number, range: string) {
  if (range === "80-100") return value >= 80;
  if (range === "55-79") return value >= 55 && value < 80;
  if (range === "0-54") return value < 55;
  return true;
}

function matchesDateRange(value: string, range: string) {
  if (range === "all") return true;

  const created = new Date(value).getTime();
  if (!Number.isFinite(created)) return false;

  const now = Date.now();
  if (range === "today") {
    return new Date(value).toDateString() === new Date().toDateString();
  }

  const days = range === "7d" ? 7 : 30;
  return now - created <= days * 24 * 60 * 60 * 1000;
}

function getLeadScoreTier(lead: InstallerLead) {
  if (lead.leadScore >= 80) return "hot";
  if (lead.leadScore >= 55) return "warm";
  return "cold";
}

function getStatusLabel(status: InstallerLeadStatus) {
  return LEAD_STATUS_OPTIONS.find(option => option.id === status)?.label ?? "Stage not recorded";
}

function formatDate(value: string) {
  if (!Number.isFinite(Date.parse(value))) return "Date not recorded";
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function formatOptionalDate(value?: string | null) {
  if (!value) {
    return "Not set";
  }

  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "Not set";
  }

  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-US", {
    currency: "USD",
    maximumFractionDigits: 0,
    style: "currency",
  }).format(Number.isFinite(value) ? value : 0);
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

function normalizeFollowUpStatus(value?: string | null): InstallerFollowUpStatus {
  const normalized = (value ?? "").trim().toLowerCase().replace(/\s+/g, "-");

  if (normalized === "report-sent" || normalized === "sent") {
    return "Report sent";
  }

  if (
    normalized === "first-follow-up-due" ||
    normalized === "follow-up-due" ||
    normalized === "queued" ||
    normalized === "scheduled"
  ) {
    return "First follow-up due";
  }

  if (normalized === "contacted") {
    return "Contacted";
  }

  if (normalized === "quote-requested" || normalized === "quoted") {
    return "Quote requested";
  }

  if (normalized === "closed" || normalized === "closed-won") {
    return "Closed";
  }

  if (normalized === "lost" || normalized === "closed-lost") {
    return "Lost";
  }

  return "Not started";
}

function getRecommendedSequence(lead: InstallerLead) {
  const steps = [
    { stepOrder: 1, timing: "Immediately", title: "Report ready email" },
    { stepOrder: 2, timing: "24 hours after report", title: "24-hour follow-up" },
    { stepOrder: 3, timing: "3 days after report", title: "3-day savings reminder" },
    { stepOrder: 4, timing: "7 days after report", title: "7-day quote CTA" },
  ];

  return steps.map((step) => {
    const stored = lead.followUpSteps.find(
      (followUpStep) => followUpStep.stepOrder === step.stepOrder
    );

    return {
      ...step,
      status: getSequenceStatusLabel(stored?.status),
    };
  });
}

function getSequenceStatusLabel(status?: string | null) {
  const normalized = (status ?? "").trim().toLowerCase();
  if (normalized === "sent") return "sent";
  if (normalized === "failed") return "failed";
  if (normalized === "skipped") return "skipped";
  if (normalized === "scheduled") return "scheduled";
  if (normalized === "queued") return "queued";
  return normalized || "Not queued";
}
