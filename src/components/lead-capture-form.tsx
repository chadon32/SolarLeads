"use client";

import type { ChangeEvent, FormEvent, InputHTMLAttributes } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { FileCheck2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReceiptReportActions } from "@/components/receipt-report-actions";
import { reportReference } from "@/lib/report-reference";
import { ReportRequestReview } from "@/components/report-request-review";
import { MAX_MONTHLY_BILL, readWholeMonthlyBill } from "@/lib/bill-average";
import { INSTALLER_NOTE_LIMIT, planQuestionInsert, questionsFor, type VisitTopicId } from "@/lib/site-visit-questions";
import { formatDisplayAddress } from "@/lib/address-format";
import { forgetMatchingEstimate } from "@/lib/estimate-resume";
import { trackEvent } from "@/lib/analytics";
import { normalizeFourfoldAttributionKey } from "@/lib/attribution";
import {
  APP_LEAD_DISCLOSURE_COPY,
  REPORT_DELIVERY_DISCLOSURE,
} from "@/lib/brand";
import type { BatteryOption } from "@/lib/batteries";
import {
  BEST_TIME_OPTIONS,
  CONTACT_METHOD_OPTIONS,
  ELECTRIC_BILL_RANGE_OPTIONS,
  HOME_OWNERSHIP_OPTIONS,
  SOLAR_TIMELINE_OPTIONS,
  getBillRangeByMonthlyBill,
  getMonthlyBillFromRange,
} from "@/lib/lead-form-values";
import { addressesMatch } from "@/lib/lead-validation";
import { formatName } from "@/lib/name-format";
import {
  formatPhoneForDisplay,
  isValidUsPhoneNumber,
  normalizePhoneNumber,
} from "@/lib/phone";
import {
  getReportEmailDeliveryCopy,
  normalizeReportEmailDeliveryStatus,
  type ReportEmailDeliveryStatus,
} from "@/lib/report-email-status";
import {
  UTILITY_BILL_FILE_TYPE_MESSAGE,
  UTILITY_BILL_MAX_FILE_SIZE_BYTES,
  UTILITY_BILL_MAX_FILE_SIZE_MESSAGE,
  UTILITY_BILL_UPLOAD_TIMEOUT_MS,
  getUtilityBillMimeType,
} from "@/lib/utility-bill-upload";
import {
  getRoofAreaM2,
  getUsableAreaM2,
  type RoofAnalysis,
} from "@/lib/roof-analysis";
import type { RoofAnalysisProof } from "@/lib/roof-analysis-proof";
import { buildSolarReportSnapshot } from "@/lib/report-snapshot";
import { buildActiveSolarEstimate, getActiveEstimateMetrics } from "@/lib/active-solar-estimate";
import {
  getInverterOption,
  getPanelById,
  type InverterType,
  type SolarPanel,
} from "@/lib/solarPanels";

type LeadCaptureFormProps = {
  visitTopics?: readonly VisitTopicId[];
  initialAddress: string;
  analysis?: RoofAnalysis | null;
  analysisProof?: RoofAnalysisProof | null;
  signedRoofAnalysis?: RoofAnalysis | null;
  activePanelCount?: number;
  initialMonthlyBill?: number;
  onMonthlyBillChange?: (bill: number) => void;
  lat?: number;
  lng?: number;
  selectedInverterType?: InverterType;
  selectedPanel?: SolarPanel | null;
  addBattery?: boolean;
  selectedBattery?: BatteryOption | null;
};

type FormValues = {
  name: string;
  email: string;
  phone: string;
  address: string;
  electricBillRange: string;
  monthlyBill: string;
  ownsHome: string;
  solarTimeline: string;
  preferredContactMethod: string;
  bestTimeToContact: string;
  installerContactConsent: boolean;
  notes: string;
};

type SavedLead = {
  id: string;
  name: string;
  email: string;
  address: string;
  monthlyBill: number;
  estimatedSavings: number;
  quoteRequested?: boolean;
  reportUrl: string;
  referralCode?: string | null;
  reportSummary?: {
    annualSavings: number | null;
    energyOffsetPct: number | null;
    monthlySavings: number | null;
    panelCount: number | null;
    paybackYears: number | null;
    systemSizeKw: number | null;
  };
  utilityBillUploaded?: boolean;
  emailDeliveryStatus?: ReportEmailDeliveryStatus;
};

type UtilityBillState = {
  error?: string;
  fileName?: string;
  message?: string;
  status: "idle" | "uploading" | "uploaded" | "error" | "unavailable";
  uploadClaim?: string;
};

declare global {
  interface Window {
    onSolartelligenceTurnstile?: (token: string) => void;
  }
}

const emptyValues: FormValues = {
  name: "",
  email: "",
  phone: "",
  address: "",
  electricBillRange: "",
  monthlyBill: "",
  ownsHome: "",
  solarTimeline: "",
  preferredContactMethod: "",
  bestTimeToContact: "",
  installerContactConsent: false,
  notes: "",
};

const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const exactBillChoice = "Enter an exact amount";
const billChoices = [...ELECTRIC_BILL_RANGE_OPTIONS, exactBillChoice];
const billInstruction = "Enter a whole-dollar amount from $1 to $" + MAX_MONTHLY_BILL.toLocaleString("en-US") + ".";
const leadFieldIds: Partial<Record<keyof FormValues, string>> = {
  name: "lead-name",
  email: "lead-email",
  phone: "lead-callback-number",
  electricBillRange: "lead-average-monthly-electric-bill",
  monthlyBill: "lead-average-monthly-electric-bill",
  address: "lead-address",
  ownsHome: "lead-owns-home-or-rents",
  solarTimeline: "lead-solar-timeline",
  preferredContactMethod: "lead-preferred-contact-method",
  bestTimeToContact: "lead-best-time-to-contact",
};

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function buildLeadNotes(values: FormValues) {
  const context = [
    `Home ownership: ${values.ownsHome}`,
    `Solar timeline: ${values.solarTimeline}`,
  ];
  const notes = values.installerContactConsent ? values.notes.trim() : "";

  return notes ? [...context, `Homeowner notes: ${notes}`].join("\n") : context.join("\n");
}

function buildFingerprint(values: FormValues) {
  return [
    values.name.trim().toLowerCase(),
    values.email.trim().toLowerCase(),
    normalizePhoneNumber(values.phone),
    values.address.trim().toLowerCase(),
    values.electricBillRange.trim().toLowerCase(),
    String(readWholeMonthlyBill(values.monthlyBill)),
    values.ownsHome.trim().toLowerCase(),
    values.solarTimeline.trim().toLowerCase(),
    values.preferredContactMethod.trim().toLowerCase(),
    values.bestTimeToContact.trim().toLowerCase(),
    String(values.installerContactConsent),
    values.notes.trim().toLowerCase(),
  ].join("|");
}

function readSessionStorageItem(key: string) {
  try {
    return window.sessionStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function readAttributionUtmId() {
  const queryValue = normalizeFourfoldAttributionKey(
    new URLSearchParams(window.location.search).get("utm_id")
  );
  return queryValue ?? normalizeFourfoldAttributionKey(
    readSessionStorageItem("solartelligenceUtmId")
  );
}

function persistSessionStorageItem(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function clearSubmittedEstimate(address: string) {
  try {
    forgetMatchingEstimate(window.localStorage, address);
    return true;
  } catch {
    return false;
  }
}

export function LeadCaptureForm({
  visitTopics = [],
  initialAddress,
  analysis,
  analysisProof,
  signedRoofAnalysis,
  activePanelCount,
  initialMonthlyBill = 200,
  onMonthlyBillChange,
  lat,
  lng,
  selectedInverterType = "string",
  selectedPanel,
  addBattery = false,
  selectedBattery,
}: LeadCaptureFormProps) {
  const router = useRouter();
  const [exactBill, setExactBill] = useState(false);
  const fieldId = (field: keyof FormValues) => field === "monthlyBill" && exactBill ? "lead-exact-monthly-amount" : leadFieldIds[field];
  const [values, setValues] = useState<FormValues>({
    ...emptyValues,
    address: formatDisplayAddress(initialAddress),
    electricBillRange: getBillRangeByMonthlyBill(initialMonthlyBill),
    monthlyBill: String(initialMonthlyBill),
  });
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>(
    {}
  );
  const [status, setStatus] = useState<
    "idle" | "submitting" | "error"
  >("idle");
  const [savedLead, setSavedLead] = useState<SavedLead | null>(null);
  const [storageWarning, setStorageWarning] = useState(false);
  const [message, setMessage] = useState(
    "Complete the form to receive your full report."
  );
  const [utilityBill, setUtilityBill] = useState<UtilityBillState>({
    status: "idle",
  });
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const formStartedAt = useRef(0);
  const formRef = useRef<HTMLFormElement | null>(null);
  const errorSummaryRef = useRef<HTMLDivElement | null>(null);
  const focusValidationSummary = useRef(false);
  const lastSubmittedFingerprint = useRef<string>("");
  const utilityBillUploadSequenceRef = useRef(0);
  const utilityBillAbortControllerRef = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    if (!focusValidationSummary.current) return;
    focusValidationSummary.current = false;
    errorSummaryRef.current?.focus();
  }, [errors]);

  useEffect(() => {
    formStartedAt.current = Date.now();
    window.onSolartelligenceTurnstile = (token: string) => {
      setTurnstileToken(token);
    };

    return () => {
      utilityBillUploadSequenceRef.current += 1;
      utilityBillAbortControllerRef.current?.abort();
      delete window.onSolartelligenceTurnstile;
    };
  }, []);

  // The dashboard is keyed by address. Only sync a changed bill here; keep
  // contact edits and any address mismatch visible until the user fixes it.
  const [lastBill, setLastBill] = useState(initialMonthlyBill);
  if (lastBill !== initialMonthlyBill) {
    setLastBill(initialMonthlyBill);
    setValues({
      ...values,
      electricBillRange: getBillRangeByMonthlyBill(initialMonthlyBill),
      monthlyBill: String(initialMonthlyBill),
    });
    setErrors({ ...errors, electricBillRange: undefined, monthlyBill: undefined });
  }

  const validate = () => {
    const nextErrors: Partial<Record<keyof FormValues, string>> = {};

    if (values.name.trim().length < 2) {
      nextErrors.name = "Please enter your full name.";
    }

    if (!isValidEmail(values.email)) {
      nextErrors.email = "Enter a valid email address.";
    }

    if (values.address.trim().length < 8) {
      nextErrors.address = "Please enter a full service address.";
    }

    if (readWholeMonthlyBill(values.monthlyBill) === null) {
      nextErrors.monthlyBill = billInstruction;
    }

    if (!exactBill && !values.electricBillRange.trim()) {
      nextErrors.electricBillRange = "Choose your average monthly electric bill.";
    }

    if (
      analysis?.validSite &&
      initialAddress.trim() &&
      values.address.trim() &&
      !addressesMatch(initialAddress, values.address)
    ) {
      nextErrors.address =
        "This address no longer matches the completed roof analysis. Re-run the estimate for the updated address.";
    }

    if (values.installerContactConsent && !values.ownsHome.trim()) {
      nextErrors.ownsHome = "Choose whether you own or rent.";
    }

    if (values.installerContactConsent && !values.solarTimeline.trim()) {
      nextErrors.solarTimeline = "Choose your solar timeline.";
    }

    if (
      values.installerContactConsent &&
      !values.preferredContactMethod.trim()
    ) {
      nextErrors.preferredContactMethod = "Choose how you prefer to be contacted.";
    }

    if (
      values.installerContactConsent &&
      values.preferredContactMethod === "Phone" &&
      !isValidUsPhoneNumber(values.phone)
    ) {
      nextErrors.phone =
        "Enter a valid 10-digit US phone number for phone follow-up.";
    }

    if (
      values.installerContactConsent &&
      values.preferredContactMethod === "Phone" &&
      !values.bestTimeToContact.trim()
    ) {
      nextErrors.bestTimeToContact = "Choose the best time to contact you.";
    }

    const valid = Object.keys(nextErrors).length === 0;
    // Focus once when the summary mounts, never after a user follows its first link.
    focusValidationSummary.current = !valid;
    setErrors(nextErrors);
    return valid;
  };

  const updateField = <K extends keyof FormValues>(
    field: K,
    value: FormValues[K]
  ) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleUtilityBillChange = async (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    const uploadSequence = utilityBillUploadSequenceRef.current + 1;
    utilityBillUploadSequenceRef.current = uploadSequence;
    utilityBillAbortControllerRef.current?.abort();
    utilityBillAbortControllerRef.current = null;

    // Clear the native value so selecting the same file retries the upload.
    input.value = "";

    const isCurrentUpload = () =>
      utilityBillUploadSequenceRef.current === uploadSequence;
    const mimeType = getUtilityBillMimeType(file.name, file.type);

    if (!mimeType) {
      setUtilityBill({
        error: UTILITY_BILL_FILE_TYPE_MESSAGE,
        fileName: file.name,
        status: "error",
      });
      return;
    }

    if (file.size > UTILITY_BILL_MAX_FILE_SIZE_BYTES) {
      setUtilityBill({
        error: UTILITY_BILL_MAX_FILE_SIZE_MESSAGE,
        fileName: file.name,
        status: "error",
      });
      return;
    }

    const abortController = new AbortController();
    utilityBillAbortControllerRef.current = abortController;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      abortController.abort();
    }, UTILITY_BILL_UPLOAD_TIMEOUT_MS);

    setUtilityBill({
      fileName: file.name,
      message: "Uploading securely...",
      status: "uploading",
    });

    try {
      const formData = new FormData();
      formData.append("bill", file);
      formData.append("address", values.address);
      formData.append("email", values.email);
      formData.append("phone", values.phone);

      const response = await fetch("/api/utility-bills", {
        method: "POST",
        body: formData,
        signal: abortController.signal,
      });

      if (!isCurrentUpload()) return;

      if (response.status === 413) {
        throw new Error(UTILITY_BILL_MAX_FILE_SIZE_MESSAGE);
      }

      const payload = (await response.json().catch(() => ({}))) as {
        message?: string;
        uploadClaim?: string;
        uploaded?: boolean;
      };

      if (!isCurrentUpload()) return;

      if (response.status === 503) {
        setUtilityBill({
          fileName: file.name,
          message:
            payload.message ||
            "Utility bill storage is not connected yet. You can still send the report without the upload.",
          status: "unavailable",
        });
        return;
      }

      if (!response.ok || !payload.uploaded || !payload.uploadClaim) {
        throw new Error(payload.message || "Utility bill upload failed.");
      }

      setUtilityBill({
        fileName: file.name,
        message: "Bill uploaded - estimate ready for review",
        status: "uploaded",
        uploadClaim: payload.uploadClaim,
      });
    } catch (error) {
      if (!isCurrentUpload()) return;

      setUtilityBill({
        error:
          timedOut
            ? "Utility bill upload timed out. Please try again."
            : error instanceof Error && error.name === "AbortError"
              ? "Utility bill upload was canceled. Please try again."
              : error instanceof Error
            ? error.message
            : "Unable to upload the utility bill. You can still send the report without it.",
        fileName: file.name,
        status: "error",
      });
    } finally {
      window.clearTimeout(timeoutId);
      if (utilityBillAbortControllerRef.current === abortController) {
        utilityBillAbortControllerRef.current = null;
      }
    }
  };

  const handleUtilityBillRemove = () => {
    utilityBillUploadSequenceRef.current += 1;
    utilityBillAbortControllerRef.current?.abort();
    utilityBillAbortControllerRef.current = null;
    setUtilityBill({ status: "idle" });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (status === "submitting") return;
    if (!validate()) return;

    const monthlyBill = readWholeMonthlyBill(values.monthlyBill);
    if (monthlyBill === null) return;
    const phoneForStorage = normalizePhoneNumber(values.phone);
    const formattedName = formatName(values.name);
    const activeEstimate = analysis?.validSite
      ? buildActiveSolarEstimate({
          analysis,
          batteryCost: addBattery && selectedBattery ? selectedBattery.cost : 0,
          inverterCostAdderPerWatt: getInverterOption(selectedInverterType)
            .costAdderPerWatt,
          monthlyBill,
          selectedPanel: selectedPanel ?? getPanelById(),
          selectedPanelCount: activePanelCount,
        })
      : null;
    const metrics = activeEstimate ? getActiveEstimateMetrics(activeEstimate) : null;
    const totalSystemCost = activeEstimate?.installedCost ?? 0;
    const totalFederalTaxCredit = activeEstimate?.taxCredit ?? 0;
    const totalNetSystemCost = activeEstimate?.netCostAfterCredit ?? 0;

    if (!analysis?.validSite || !metrics || metrics.panelCount < 1 || !(metrics.annualKwh > 0) ||
        !Number.isFinite(metrics.annualSavings) || metrics.annualSavings < 0) {
      setStatus("error");
      setMessage("Complete a valid Solar API roof analysis before generating the report.");
      return;
    }

    const reportSnapshot = buildSolarReportSnapshot({
      activePanelCount,
      address: values.address.trim(),
      analysis,
      lat,
      lng,
      metrics,
      monthlyBill,
    });

    if (utilityBill.status === "uploading") {
      setStatus("error");
      setMessage(
        "Your utility bill is still uploading. Please wait a moment or remove it before submitting."
      );
      return;
    }

    const fingerprint = buildFingerprint(values);

    if (fingerprint === lastSubmittedFingerprint.current) {
      setStatus("error");
      setMessage("This report request was already submitted.");
      return;
    }

    setStatus("submitting");
    setMessage("Saving your report request...");

    const referredBy = readSessionStorageItem("referredBy");

    try {
      const utilityBillUploadClaim =
        utilityBill.status === "uploaded" ? utilityBill.uploadClaim : undefined;

      const response = await fetch("/api/leads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: formattedName,
          email: values.email.trim(),
          phone: phoneForStorage,
          companyWebsite: honeypot,
          formStartedAt: formStartedAt.current,
          address: values.address.trim(),
          electricBillRange: values.electricBillRange,
          monthlyBill,
          preferredContactMethod: values.preferredContactMethod,
          bestTimeToContact: values.bestTimeToContact,
          ...(values.installerContactConsent && {
            ownsHome: values.ownsHome,
            solarTimeline: values.solarTimeline,
            notes: buildLeadNotes(values),
          }),
          installerContactConsent: values.installerContactConsent,
          quoteRequested: values.installerContactConsent,
          panelCount: metrics.panelCount,
          systemSizeKw: metrics.systemKw,
          annualSavings: metrics.annualSavings,
          monthlySavings: metrics.monthlySavings,
          annualEnergyKwh: metrics.annualKwh,
          roofAnalysisProof: analysisProof ?? undefined,
          signedRoofAnalysis: signedRoofAnalysis ?? undefined,
          energyOffsetPct: metrics.coveragePct,
          solarSuitabilityScore: reportSnapshot.solarReadinessScore,
          roofAreaSqm: getRoofAreaM2(analysis),
          usableAreaSqm: getUsableAreaM2(analysis),
          roofPitchDegrees: metrics.avgPitchDeg,
          reportSnapshot,
          lat,
          lng,
          pdfGenerated: false,
          utilityBillUploadClaim,
          utilityBillUploaded: Boolean(utilityBillUploadClaim),
          batteryAdded: addBattery,
          batteryBrand: selectedBattery?.brand,
          batteryModel: selectedBattery?.model,
          batteryCost: selectedBattery?.cost,
          referredBy,
          selectedPanelBrand: selectedPanel?.brand,
          selectedPanelModel: selectedPanel?.model,
          selectedPanelWatts: selectedPanel?.watts,
          systemCostBeforeIncentives: totalSystemCost,
          federalTaxCredit: totalFederalTaxCredit,
          netSystemCost: totalNetSystemCost,
          selectedInverterType,
          turnstileToken,
          utm_id: readAttributionUtmId() ?? undefined,
          website: honeypot,
        }),
      });

      const payload: { message?: string; lead?: SavedLead } = await response
        .json()
        .catch(() => ({}));

      if (!response.ok || !payload.lead) {
        setStatus("error");
        setMessage(payload.message || "Could not save your report request.");
        return;
      }

      lastSubmittedFingerprint.current = fingerprint;
      // Keep the server-confirmed lead in memory before optional browser APIs
      // run. A storage failure must not turn a successful save into a retry.
      setSavedLead(payload.lead);

      const thankYouPayload = {
          reportReference: reportReference(payload.lead.id),
          address: formatDisplayAddress(payload.lead.address),
          annualSavings:
            payload.lead.reportSummary?.annualSavings ?? metrics.annualSavings,
          batteryAdded: addBattery,
          batteryBrand: selectedBattery?.brand,
          batteryCost: selectedBattery?.cost,
          batteryModel: selectedBattery?.model,
          email: values.email.trim(),
          firstName: formattedName.split(/\s+/)[0] ?? "there",
          panelCount:
            payload.lead.reportSummary?.panelCount ?? metrics.panelCount,
          panelBrand: selectedPanel?.brand,
          panelModel: selectedPanel?.model,
          paybackYears:
            payload.lead.reportSummary?.paybackYears ?? metrics.paybackYears,
          preferredContactMethod: values.preferredContactMethod,
          emailDeliveryStatus: payload.lead.emailDeliveryStatus,
          bestTimeToContact: values.installerContactConsent && values.preferredContactMethod === "Phone" ? values.bestTimeToContact : "",
          quoteRequested: values.installerContactConsent,
          referralCode: payload.lead.referralCode,
          reportUrl: payload.lead.reportUrl,
          systemKw:
            payload.lead.reportSummary?.systemSizeKw ?? metrics.systemKw,
          utilityBillUploaded: Boolean(payload.lead.utilityBillUploaded),
      };

      try {
        trackEvent("lead_submitted", {
          contact_requested: values.installerContactConsent,
          panel_count_bucket: getPanelCountBucket(metrics.panelCount),
        });
      } catch {
        // Analytics is optional and must not affect a confirmed submission.
      }

      const serializedThankYouPayload = JSON.stringify(thankYouPayload);
      const sessionStoragePersisted =
        persistSessionStorageItem("solartelligenceThankYou", serializedThankYouPayload) &&
        persistSessionStorageItem("solarLeadData", serializedThankYouPayload);
      const localStorageCleaned = clearSubmittedEstimate(initialAddress);

      if (!sessionStoragePersisted || !localStorageCleaned) {
        setStorageWarning(true);
        return;
      }

      router.push("/thank-you");
    } catch {
      setStatus("error");
      setMessage("Network error. Please try again.");
    }
  };

  if (savedLead) {
    return (
      <SavedReportConfirmation
        lead={savedLead}
        storageWarning={storageWarning}
      />
    );
  }

  const activeErrors = (
    Object.entries(errors) as [keyof FormValues, string | undefined][]
  ).filter(([, error]) => Boolean(error));

  return (
    <div className="grid gap-5">
      {turnstileSiteKey ? (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js"
          strategy="afterInteractive"
        />
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="rounded-card border border-ridge bg-night/50 p-4 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div>
              <h3 className="text-2xl font-semibold text-ink">Send my full solar report</h3>
              <p className="mt-2 max-w-xl text-[0.9375rem] leading-7 text-ink-muted">
              We&rsquo;ll email a secure link to view or download your PDF. Installer contact is optional. A phone number is not needed for a report or email follow-up.
              </p>
            </div>
            <p className="text-sm text-ink-dim">
              <span aria-hidden="true" className="text-sun">*</span> Required
            </p>
          </div>

          {activeErrors.length > 0 ? (
            <div
              ref={errorSummaryRef}
              id="lead-form-errors"
              tabIndex={-1}
              role="alert"
              className="mt-5 rounded-card border border-rose-300/25 bg-rose-300/10 px-4 py-3 text-left outline-none focus:ring-2 focus:ring-rose-200"
            >
              <p className="font-semibold text-rose-100">
                Please review {activeErrors.length} highlighted field
                {activeErrors.length === 1 ? "" : "s"}.
              </p>
              <ul className="mt-2 grid gap-1 text-sm text-rose-200">
                {activeErrors.map(([field, error]) =>
                  error ? (
                    <li key={field}>
                      <a
                        className="underline underline-offset-2 hover:text-ink"
                        href={`#${fieldId(field)}`}
                        onClick={(event) => {
                          const target = document.getElementById(fieldId(field) ?? "");
                          if (!target) return;
                          event.preventDefault();
                          target.focus();
                        }}
                      >
                        {error}
                      </a>
                    </li>
                  ) : null
                )}
              </ul>
            </div>
          ) : null}

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div aria-hidden="true" className="hidden">
              <label>
                Website
                <input
                  autoComplete="off"
                  tabIndex={-1}
                  type="text"
                  value={honeypot}
                  onChange={(event) => setHoneypot(event.target.value)}
                />
              </label>
            </div>
            <Field
              label="Name"
              required
              value={values.name}
              onChange={(value) => updateField("name", value)}
              error={errors.name}
              placeholder="Your full name"
              autoComplete="name"
            />
            <Field
              label="Email"
              required
              value={values.email}
              onChange={(value) => updateField("email", value)}
              error={errors.email}
              placeholder="you@example.com"
              type="email"
              autoComplete="email"
            />
            <SelectField
              label="Average monthly electric bill"
              required
              value={exactBill ? exactBillChoice : values.electricBillRange}
              onChange={(value) => {
                setExactBill(value === exactBillChoice);
                if (value === exactBillChoice || value === values.electricBillRange) return;
                updateField("electricBillRange", value);
                const nextMonthlyBill = getMonthlyBillFromRange(value);
                updateField("monthlyBill", String(nextMonthlyBill));
                onMonthlyBillChange?.(nextMonthlyBill);
              }}
              options={billChoices}
              error={errors.electricBillRange || (!exactBill ? errors.monthlyBill : undefined)}
              helperText={exactBill ? "Enter the monthly amount from your bill." :
                `Your report uses $${Number(values.monthlyBill).toLocaleString("en-US")}/month. Choosing a different range uses a typical amount in that range.`}
            />
            {exactBill && (
              <Field label="Exact monthly amount" required prefix="$" inputMode="numeric" placeholder="e.g. 211"
                value={values.monthlyBill} error={errors.monthlyBill} helperText={billInstruction}
                onChange={raw => {
                  const amount = readWholeMonthlyBill(raw);
                  updateField("monthlyBill", raw);
                  updateField("electricBillRange", amount === null ? "" : getBillRangeByMonthlyBill(amount));
                  if (amount !== null) onMonthlyBillChange?.(amount);
                }} />
            )}
            <div className="sm:col-span-2">
              <Field
                label="Address"
              required
                value={values.address}
                onChange={(value) => updateField("address", value)}
                error={errors.address}
                placeholder="Service address"
                autoComplete="street-address"
              />
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-card border border-ridge bg-night/50 px-4 py-3 sm:col-span-2">
              <input id="lead-installer-consent" type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-sky-200"
                checked={values.installerContactConsent} onChange={event => {
                  updateField("installerContactConsent", event.target.checked);
                  if (!event.target.checked) {
                    updateField("ownsHome", "");
                    updateField("solarTimeline", "");
                    updateField("preferredContactMethod", "");
                    updateField("bestTimeToContact", "");
                    updateField("phone", "");
                    updateField("notes", "");
                  }
                }} />
              <span>
                <span className="block text-sm font-semibold text-ink">Optional installer follow-up</span>
                <span className="mt-1 block text-sm leading-6 text-ink-muted">{APP_LEAD_DISCLOSURE_COPY}</span>
              </span>
            </label>
            {values.installerContactConsent ? (
              <>
              <SelectField
                label="Owns home or rents"
                required
                value={values.ownsHome}
                onChange={(value) => updateField("ownsHome", value)}
                options={HOME_OWNERSHIP_OPTIONS}
                error={errors.ownsHome}
              />
              <SelectField
                label="Solar timeline"
                required
                value={values.solarTimeline}
                onChange={(value) => updateField("solarTimeline", value)}
                options={SOLAR_TIMELINE_OPTIONS}
                error={errors.solarTimeline}
              />
              <SelectField
                label="Preferred contact method"
                required
                value={values.preferredContactMethod}
                onChange={(value) => {
                  updateField("preferredContactMethod", value);
                  if (value !== "Phone") {
                    updateField("phone", "");
                    updateField("bestTimeToContact", "");
                  }
                }}
                options={CONTACT_METHOD_OPTIONS}
                error={errors.preferredContactMethod}
              />
              </>
            ) : null}
            {values.installerContactConsent &&
            values.preferredContactMethod === "Phone" ? (
              <>
              <Field label="Callback number" required value={values.phone}
                onChange={value => updateField("phone", formatPhoneForDisplay(value))}
                error={errors.phone} placeholder="10-digit US phone number" type="tel" inputMode="tel" autoComplete="tel" />
              <SelectField
                label="Best time to contact"
              required
                value={values.bestTimeToContact}
                onChange={(value) => updateField("bestTimeToContact", value)}
                options={BEST_TIME_OPTIONS}
                error={errors.bestTimeToContact}
              />
              </>
            ) : null}
            {values.installerContactConsent && (
              <details className="sm:col-span-2">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-sky-100">
                  {visitTopics.length ? "Add questions from my site visit checklist (optional)" : "Add a question for the installer (optional)"}
                </summary>
                <InstallerQuestionField visitTopics={visitTopics} value={values.notes} onChange={value => updateField("notes", value)} />
              </details>
            )}
          </div>

          <UtilityBillUploadCard
            state={utilityBill}
            onChange={handleUtilityBillChange}
            onRemove={handleUtilityBillRemove}
          />
          <ReportRequestReview
            values={values}
            exactBill={exactBill}
            billStatus={utilityBill.status}
            attached={Boolean(utilityBill.uploadClaim)}
            filename={utilityBill.fileName}
          />

          {turnstileSiteKey ? (
            <div className="mt-4 flex justify-center">
              <div
                className="cf-turnstile"
                data-callback="onSolartelligenceTurnstile"
                data-sitekey={turnstileSiteKey}
                data-theme="dark"
              />
            </div>
          ) : null}

          <p className="mt-6 text-sm leading-6 text-ink-dim">
            If you choose Save for later on the website, your roof settings stay on this device for up to 48 hours. {REPORT_DELIVERY_DISCLOSURE} Installer
            contact stays off unless you tick the box above. See our{" "}
            <Link className="text-sky-200 underline underline-offset-4 hover:text-ink" href="/privacy">
              privacy notice
            </Link>{" "}
            and{" "}
            <Link className="text-sky-200 underline underline-offset-4 hover:text-ink" href="/terms">
              estimate terms
            </Link>
            .
          </p>

          <div className="mt-5">
            <Button type="submit" disabled={status === "submitting"} className="min-h-12 w-full px-6 sm:w-auto">
              {status === "submitting" ? (
                <span className="inline-flex items-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-on-sun/20 border-t-on-sun" />
                  Sending your report…
                </span>
              ) : (
                "Send my full report"
              )}
            </Button>
          </div>

          <p
            aria-live="polite"
            className={`mt-3 text-sm font-medium ${status === "error" ? "text-rose-300" : "text-ink-muted"}`}
          >
            {status === "idle" ? "" : message}
          </p>
        </form>

        <aside aria-labelledby="report-next-steps-heading" className="h-fit rounded-card border border-ridge bg-night/50 p-5 sm:p-6">
          <h4 id="report-next-steps-heading" className="text-lg font-semibold text-ink">
            What happens next
          </h4>
          <ol className="mt-4 grid gap-4">
            {[
              ["We check your details", "So the report matches this address and bill."],
              ["Your report arrives by email", "A PDF with your roof layout, savings and assumptions."],
              ["An installer follows up, only if you asked", "Leave the box unticked and nobody calls."],
            ].map(([title, detail], index) => (
              <li key={title} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-ridge text-sm font-semibold text-ink"
                >
                  {index + 1}
                </span>
                <span>
                  <span className="block text-sm font-semibold text-ink">{title}</span>
                  <span className="mt-0.5 block text-sm leading-6 text-ink-muted">{detail}</span>
                </span>
              </li>
            ))}
          </ol>
        </aside>
      </div>

    </div>
  );
}

function SavedReportConfirmation({
  lead,
  storageWarning,
}: {
  lead: SavedLead;
  storageWarning: boolean;
}) {
  const confirmationHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const emailDeliveryStatus = normalizeReportEmailDeliveryStatus(
    lead.emailDeliveryStatus
  );
  const emailDeliveryCopy = getReportEmailDeliveryCopy(emailDeliveryStatus);

  useEffect(() => {
    confirmationHeadingRef.current?.focus();
  }, []);

  return (
    <section
      aria-labelledby="report-save-confirmation"
      className="rounded-card border border-emerald-300/20 bg-emerald-300/[0.06] p-5 sm:p-6"
    >
      <p className="text-xs font-semibold text-emerald-200">
        Report saved
      </p>
      <h3
        id="report-save-confirmation"
        ref={confirmationHeadingRef}
        tabIndex={-1}
        className="mt-3 text-2xl font-semibold tracking-tight text-ink"
      >
        Your solar report is ready.
      </h3>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-200">
        {emailDeliveryStatus === "sent"
          ? `We emailed your personalized report to ${lead.email}.`
          : emailDeliveryCopy.message}
      </p>
      {storageWarning ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-4 rounded-card border border-amber-200/20 bg-amber-200/10 px-4 py-3 text-sm leading-6 text-amber-50"
        >
          Browser storage was unavailable, but your report was saved. This
          confirmation is kept on this page and no second request is needed.
        </p>
      ) : null}
      <ReceiptReportActions reportUrl={lead.reportUrl} receiptId={lead.id} email={lead.email} delivery={lead.emailDeliveryStatus} />
      <p className="mt-3 text-sm text-slate-300">Saved for {formatDisplayAddress(lead.address)}.</p>
    </section>
  );
}

function getPanelCountBucket(panelCount: number) {
  if (panelCount < 10) return "under_10";
  if (panelCount < 20) return "10_19";
  if (panelCount < 30) return "20_29";
  return "30_plus";
}

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  error?: string;
  type?: string;
  inputMode?: InputHTMLAttributes<HTMLInputElement>["inputMode"];
  prefix?: string;
  autoComplete?: string;
  helperText?: string;
  required?: boolean;
};

const fieldInputBase =
  "min-h-12 w-full rounded-control border px-4 py-3 text-base text-ink outline-none transition-colors";
const fieldInputNormal =
  "border-ridge bg-raised placeholder:text-ink-dim focus:border-sky-300";
const fieldInputError =
  "border-rose-300/80 bg-rose-950/25 placeholder:text-rose-100/60 focus:border-rose-200";

function FieldLabel({
  error,
  htmlFor,
  label,
  required,
}: {
  error?: string;
  htmlFor: string;
  label: string;
  required?: boolean;
}) {
  // The star is a sibling of the <label>, so the field's name stays exactly the label text;
  // aria-required on the control tells assistive tech it is required.
  return (
    <span className="mb-2 flex items-baseline gap-1 text-sm font-semibold">
      <label htmlFor={htmlFor} className={error ? "text-rose-100" : "text-ink"}>
        {label}
      </label>
      {required ? (
        <span aria-hidden="true" className="text-sun">
          *
        </span>
      ) : null}
    </span>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  error,
  type = "text",
  inputMode,
  prefix,
  autoComplete,
  helperText,
  required = false,
}: FieldProps) {
  const inputId = toFieldId(label);
  const descriptionId = `${inputId}-${error ? "error" : "help"}`;

  return (
    <div className="block">
      <FieldLabel error={error} htmlFor={inputId} label={label} required={required} />
      <div className="relative">
        {prefix ? (
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-slate-400">
            {prefix}
          </span>
        ) : null}
        <input
          id={inputId}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          inputMode={inputMode}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          aria-required={required || undefined}
          aria-describedby={error || helperText ? descriptionId : undefined}
          className={`${fieldInputBase} ${prefix ? "pl-8" : ""} ${error ? fieldInputError : fieldInputNormal}`}
        />
      </div>
      {error ? (
        <p id={descriptionId} className="mt-2 text-sm text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
      {!error && helperText ? (
        <p id={descriptionId} className="mt-2 text-sm leading-6 text-ink-dim">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

function SelectField({
  error,
  helperText,
  label,
  onChange,
  options,
  required = false,
  value,
}: {
  error?: string;
  helperText?: string;
  label: string;
  onChange: (value: string) => void;
  options: readonly string[];
  required?: boolean;
  value: string;
}) {
  const inputId = toFieldId(label);
  const descriptionId = `${inputId}-${error ? "error" : "help"}`;

  return (
    <div className="block">
      <FieldLabel error={error} htmlFor={inputId} label={label} required={required} />
      <select
        id={inputId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-required={required || undefined}
        aria-describedby={error || helperText ? descriptionId : undefined}
        className={`${fieldInputBase} ${error ? fieldInputError : fieldInputNormal}`}
      >
        <option value="" disabled className="bg-slate-950">
          Select an option
        </option>
        {options.map((option) => (
          <option key={option} value={option} className="bg-slate-950">
            {option}
          </option>
        ))}
      </select>
      {error ? (
        <p id={descriptionId} className="mt-2 text-sm text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
      {!error && helperText ? (
        <p id={descriptionId} className="mt-2 text-sm leading-6 text-ink-dim">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}

const installerQuestionStarters = [
  ["Savings", "How much of my electric bill would I still pay after going solar?"],
  ["My roof", "What would you check on my roof before recommending panels?"],
  ["Battery backup", "What could a battery keep running during an outage at my home?"],
] as const;

function InstallerQuestionField({
  onChange,
  value,
  visitTopics,
}: {
  onChange: (value: string) => void;
  value: string;
  visitTopics: readonly VisitTopicId[];
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const questions = questionsFor(visitTopics);
  const batch = planQuestionInsert(value, visitTopics);
  const addQuestions = (ids: readonly VisitTopicId[]) => {
    const next = planQuestionInsert(value, ids);
    if (!next.missing || next.overBy) return;
    onChange(next.note);
    input.current?.focus();
  };

  return (
    <div className="block">
      {questions.length > 0 && <fieldset className="mb-3 min-w-0 rounded-card border border-ridge p-3">
        <legend className="px-1 text-sm font-semibold text-ink">From my Roof &amp; shade checklist</legend>
        <p className="text-sm leading-6 text-ink-muted">Add the questions you want the installer to see. You can edit or remove them below before sending. Calendar details are not included.</p>
        <ul className="mt-2 divide-y divide-ridge">
          {questions.map(([id, label, question]) => {
            const plan = planQuestionInsert(value, [id]);
            return <li key={id} className="py-2">
              <p className="text-sm leading-6 text-ink">{question}</p>
              <button type="button" className="min-h-11 text-sm font-semibold text-sky-100 underline underline-offset-4 disabled:no-underline disabled:text-ink-muted"
                disabled={!plan.missing || plan.overBy > 0} aria-label={"Add question: " + label} onClick={() => addQuestions([id])}>
                {!plan.missing ? "Already in note" : plan.overBy ? "Not enough space in note" : "Add to my note"}
              </button>
            </li>;
          })}
        </ul>
        {questions.length > 1 && <button type="button" disabled={!batch.missing || batch.overBy > 0}
          className="btn btn-secondary min-h-11 px-3 text-sm" onClick={() => addQuestions(visitTopics)}>Add all selected questions</button>}
        <p role="status" className="mt-1 text-xs leading-5 text-ink-muted">{!batch.missing ? "All selected questions are in your note." :
          batch.overBy ? "To add all selected questions, shorten your note by " + batch.overBy + " characters. Nothing was cut." : ""}</p>
      </fieldset>}
      <FieldLabel htmlFor="lead-installer-question" label="Your question or note" />
      <p id="lead-question-hint" className="mb-2 text-sm text-ink-muted">Write your own, or start with a topic and edit the question.</p>
      {!value && <div role="group" aria-label="Question starters" className="mb-3 flex flex-wrap gap-2">
        {installerQuestionStarters.map(([topic, question]) => (
          <button key={topic} type="button" className="min-h-11 rounded-full border border-ridge px-4 text-sm font-semibold text-sky-100 hover:border-sky-200"
            onClick={() => { onChange(question); input.current?.focus(); }}>
            {topic}
          </button>
        ))}
      </div>}
      <textarea
        ref={input}
        id="lead-installer-question"
        aria-describedby="lead-question-hint"
        maxLength={INSTALLER_NOTE_LIMIT}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="What would you like the installer to answer first?"
        className={`${fieldInputBase} ${fieldInputNormal} min-h-28 resize-y leading-7`}
      />
    </div>
  );
}

function toFieldId(label: string) {
  return `lead-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function UtilityBillUploadCard({
  onChange,
  onRemove,
  state,
}: {
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
  state: UtilityBillState;
}) {
  const isUploaded = state.status === "uploaded";
  const isUploading = state.status === "uploading";
  const hasSelectedFile = Boolean(state.fileName);

  return (
    <section
      aria-busy={isUploading}
      className="mt-5 rounded-card border border-sky-300/14 bg-sky-300/[0.055] p-4"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-sky-200/18 bg-sky-300/10 text-sky-100">
            {isUploaded ? (
              <FileCheck2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <UploadCloud className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">
              Attach a utility bill (optional)
            </p>
            <p className="mt-1 text-sm leading-6 text-slate-300">
              Your file uploads when you select it. It can be reviewed with your request; it does not change the monthly bill amount used in your estimate.
            </p>
            <p
              id="utility-bill-upload-help"
              className="mt-2 text-xs leading-5 text-slate-400"
            >
              Optional. PDF, JPG, or PNG up to 4MB. Used only for your solar estimate.
            </p>
          </div>
        </div>
        <label
          htmlFor="utility-bill-upload"
          className="btn btn-secondary min-h-11 shrink-0 cursor-pointer px-4 py-2.5 focus-within:ring-2 focus-within:ring-sky-200 focus-within:ring-offset-2 focus-within:ring-offset-slate-950"
        >
          {isUploading
            ? "Choose another bill"
            : isUploaded
              ? "Replace bill"
              : "Upload bill"}
          <input
            id="utility-bill-upload"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            className="sr-only"
            aria-describedby="utility-bill-upload-help"
            onChange={onChange}
          />
        </label>
      </div>
      {hasSelectedFile ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400">Selected file: {state.fileName}</p>
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/12 bg-slate-950/45 px-4 py-2 text-xs font-semibold text-sky-100 transition hover:border-sky-200/35 hover:bg-slate-950/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200"
          >
            {isUploading ? "Continue without bill" : "Remove bill"}
          </button>
        </div>
      ) : null}
      {state.message ? (
        <p
          className={`mt-3 inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
            isUploaded
              ? "bg-emerald-300/14 text-emerald-100"
              : "bg-amber-300/12 text-amber-100"
          }`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {state.message}
        </p>
      ) : null}
      {state.error ? (
        <p
          className="mt-3 rounded-card border border-rose-300/18 bg-rose-300/10 px-3 py-2 text-sm text-rose-100"
          role="alert"
          aria-atomic="true"
        >
          {state.error}
        </p>
      ) : null}
    </section>
  );
}
