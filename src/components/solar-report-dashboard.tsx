"use client";

import { ArrowRight, ChevronDown } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import {
  type KeyboardEvent,
  type ReactNode,
  useMemo,
  useState,
} from "react";
import { PanelComparison } from "@/components/panel-comparison";
import { LoanOfferCheck } from "@/components/loan-offer-check";
import { EMPTY_LOAN_OFFER, type LoanOffer } from "@/lib/loan-offer";
import { ProviderQuoteCheck } from "@/components/provider-quote-check";
import { evaluateProviderQuote, EMPTY_PROVIDER_QUOTES, type ProviderQuotes } from "@/lib/provider-quote";
import type { RoofAnalysis } from "@/lib/roof-analysis";
import { RedactedScenarioShareCard } from "@/components/redacted-scenario-share-card";
import { InstallerQuoteComparison, ScenarioComparison } from "@/components/estimate-planning-tools";
import type { EstimateSnapshot, SetupControls } from "@/lib/setup-comparison";
import type { CashQuoteDraft } from "@/lib/installer-quote-comparison";
import { InstallerVisitAgenda, type VisitCalendarDraft } from "@/components/installer-visit-agenda";
import type { VisitTopicId } from "@/lib/site-visit-questions";
import { EMPTY_VISIT } from "@/lib/site-visit-calendar";
import { billOptionsIncluding } from "@/lib/monthly-bill-options";
import { BillAverageCalculator, ExactBillEditor } from "@/components/bill-average-calculator";
import { AnnualUsageMatch, type UsageMatchDraft } from "@/components/annual-usage-match";
import { SolarBillBreakdown } from "@/components/solar-bill-breakdown";
import { DEFAULT_UTILITY_INPUTS } from "@/lib/utility-comparison";
import { AC_OUTPUT_FACTOR, AC_OUTPUT_SOURCE } from "@/lib/solar-production";
import { BatteryRuntimePlanner } from "@/components/battery-runtime-planner";
import { DEFAULT_BACKUP_SCENARIO, estimateBatteryRuntime, runtimeLabel, type BackupScenario } from "@/lib/battery-runtime";
import {
  buildSolarAdvisorInputFromAnalysis,
  buildSolarAdvisorProfile,
  type SolarAdvisorProfile,
} from "@/lib/solar-advisor";
import {
  ARIZONA_AVG_RATE_PER_KWH,
} from "@/lib/solar-metrics";
import {
  ARIZONA_EXPORT_CREDIT_PER_KWH,
  ARIZONA_EXPORT_CREDIT_SOURCE,
  ARIZONA_FIXED_MONTHLY_CHARGE,
  ARIZONA_INSTALLED_COST_MARKET,
  ARIZONA_RATE_SOURCE,
  SOLAR_SELF_CONSUMPTION_SHARE,
} from "@/lib/solar-assumptions";
import { buildActiveSolarEstimate, getActiveEstimateMetrics } from "@/lib/active-solar-estimate";
import {
  BATTERY_OPTIONS,
  getBatteryById,
  type BatteryOption,
} from "@/lib/batteries";
import {
  calculateArizonaStateSolarCredit,
  calculateFederalResidentialSolarCredit,
  calculateTwentyYearSolarCosts,
  DEFAULT_UTILITY_ESCALATION,
  getFederalResidentialSolarCreditRate,
} from "@/lib/financial-model";
import {
  calculateLoanScenario,
  compareCashPrices,
  DEFAULT_LOAN_TERMS,
  type LoanTerms,
} from "@/lib/financing-comparison";
import {
  detectArizonaUtility,
  getInverterOption,
  getPanelAreaM2,
  getPanelById,
  getPanelDimensionsMeters,
  getRoofShadeRiskLabel,
  INVERTER_OPTIONS,
  type InverterType,
  type SolarPanel,
} from "@/lib/solarPanels";
import { getRoofOutput } from "@/lib/roof-output";

type SolarReportDashboardProps = {
  activeTab?: DetailTab;
  address: string;
  analysis: RoofAnalysis;
  activePanelCount?: number;
  onApplySetup: (setup: SetupControls) => void;
  onPanelCountChange?: (count: number) => void;
  monthlyBill?: number;
  onSelectedInverterTypeChange?: (inverterType: InverterType) => void;
  onSelectedPanelIdChange?: (panelId: string, count?: number) => void;
  onAddBatteryChange?: (addBattery: boolean) => void;
  onBatteryOptionChange?: (batteryOption: string) => void;
  onMonthlyBillChange?: (monthlyBill: number) => void;
  /** Show a picker here when the host has no header bill picker. */
  showSavingsBillPicker?: boolean;
  onTabChange?: (tab: DetailTab) => void;
  addBattery?: boolean;
  batteryOption?: string;
  selectedInverterType?: InverterType;
  selectedPanelId?: string;
  renderReportForm?: (topics: readonly VisitTopicId[]) => ReactNode;
};

export type DetailTab = "overview" | "roof" | "panels" | "savings" | "financing" | "send";
type FinancingMode = "buy" | "lease" | "loan";
type MetricSource =
  | "solar-api"
  | "manufacturer"
  | "modeled"
  | "user-adjusted"
  | "illustrative"
  | "estimated";

const detailTabs: Array<{ id: DetailTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "roof", label: "Roof & shade" },
  { id: "panels", label: "Panels" },
  { id: "savings", label: "Savings" },
  { id: "financing", label: "Financing" },
  // The iOS app finds this tab by its exact text ("Send Report"); keep it in sync with
  // mobile/src/analysis-bridge.ts before renaming.
  { id: "send", label: "Send Report" },
];

const financingCopy: Record<FinancingMode, string> = {
  buy:
    "Pay for the system up front. Compare your cash price with the electric bills it could offset over 20 years.",
  lease:
    "Use solar with a third-party owner handling system costs. A lease or PPA may reduce upfront cost, though long-term savings can be lower.",
  loan:
    "Own your system and pay over time. Loan pricing, approval, fees, and final terms depend on the lender and installer.",
};

export function SolarReportDashboard({
  activeTab: externalActiveTab,
  activePanelCount,
  onApplySetup,
  onPanelCountChange,
  address,
  analysis,
  monthlyBill: externalMonthlyBill = 200,
  onAddBatteryChange,
  onBatteryOptionChange,
  onMonthlyBillChange,
  showSavingsBillPicker = true,
  onSelectedInverterTypeChange,
  onSelectedPanelIdChange,
  onTabChange,
  addBattery = false,
  batteryOption,
  selectedInverterType = "string",
  selectedPanelId,
  renderReportForm,
}: SolarReportDashboardProps) {
  const monthlyBill = externalMonthlyBill;
  const [internalActiveTab, setInternalActiveTab] = useState<DetailTab>("overview");
  const [financingMode, setFinancingMode] = useState<FinancingMode>("loan");
  const [loanTerms, setLoanTerms] = useState(DEFAULT_LOAN_TERMS);
  const [loanOffer, setLoanOffer] = useState(EMPTY_LOAN_OFFER);
  const [leaseQuote, setLeaseQuote] = useState(EMPTY_PROVIDER_QUOTES);
  const [baseline, setBaseline] = useState<EstimateSnapshot | null>(null);
  const [cashQuote, setCashQuote] = useState<CashQuoteDraft>({ price: "", size: "" });
  const [secondCashQuote, setSecondCashQuote] = useState<CashQuoteDraft | null>(null);
  const [backupScenario, setBackupScenario] = useState(DEFAULT_BACKUP_SCENARIO);
  const [usageMatch, setUsageMatch] = useState<UsageMatchDraft>({ usage: "" });
  const [utilityInputs, setUtilityInputs] = useState(DEFAULT_UTILITY_INPUTS);
  const [visitTopics, setVisitTopics] = useState<VisitTopicId[]>([]);
  const [visitSchedule, setVisitSchedule] = useState<VisitCalendarDraft>(EMPTY_VISIT);
  const [selectedAdvisorQuestion, setSelectedAdvisorQuestion] = useState(0);
  const selectedPanel = getPanelById(selectedPanelId);
  const selectedInverter = getInverterOption(selectedInverterType);
  const selectedBattery = addBattery ? getBatteryById(batteryOption) : null;
  const activeTab = externalActiveTab ?? internalActiveTab;
  const [reportFormOpened, setReportFormOpened] = useState(activeTab === "send");
  if (activeTab === "send" && !reportFormOpened) {
    setReportFormOpened(true);
  }
  const values = useMemo(
    () =>
      buildDashboardValues(
        analysis,
        monthlyBill,
        activePanelCount,
        selectedPanel,
        selectedInverter.costAdderPerWatt,
        selectedBattery
      ),
    [
      activePanelCount,
      analysis,
      monthlyBill,
      selectedInverter.costAdderPerWatt,
      selectedBattery,
      selectedPanel,
    ]
  );

  const setActiveTab = (tab: DetailTab) => {
    setInternalActiveTab(tab);
    onTabChange?.(tab);
  };
  const handleDetailTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentTab: DetailTab
  ) => {
    const currentTabIndex = detailTabs.findIndex(({ id }) => id === currentTab);
    if (currentTabIndex === -1) {
      return;
    }

    let nextTabIndex: number;
    switch (event.key) {
      case "ArrowRight":
        nextTabIndex = (currentTabIndex + 1) % detailTabs.length;
        break;
      case "ArrowLeft":
        nextTabIndex =
          (currentTabIndex - 1 + detailTabs.length) % detailTabs.length;
        break;
      case "Home":
        nextTabIndex = 0;
        break;
      case "End":
        nextTabIndex = detailTabs.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const nextTab = detailTabs[nextTabIndex].id;
    setActiveTab(nextTab);
    document.getElementById(`report-tab-${nextTab}`)?.focus();
  };
  const openSection = (tab: DetailTab) => {
    setActiveTab(tab);
    window.requestAnimationFrame(() => {
      document.getElementById(`report-tab-${tab}`)?.focus({ preventScroll: true });
      document
        .getElementById("report-dashboard")
        ?.scrollIntoView({ behavior: "instant", block: "start" });
    });
  };

  return (
    <section
      id="report-dashboard"
      className="w-full min-w-0 max-w-full rounded-card border border-ridge bg-dusk p-3 sm:p-4 lg:col-span-12"
    >
      <div
        role="tablist"
        aria-label="Solar report detail sections"
        className="grid grid-cols-3 gap-1 rounded-card border border-ridge bg-night p-1 xl:grid-cols-6 xl:rounded-full"
      >
        {detailTabs.map((tab) => (
          <button
            key={tab.id}
            id={`report-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            aria-controls="report-tabpanel"
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(event) => handleDetailTabKeyDown(event, tab.id)}
            className={`min-h-11 rounded-full px-2 py-2 text-sm font-semibold leading-5 xl:px-4 ${
              activeTab === tab.id
                ? "bg-ink text-night"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        id="report-tabpanel"
        role="tabpanel"
        aria-labelledby={`report-tab-${activeTab}`}
        className="mt-4"
      >
          {renderReportForm && (activeTab === "savings" || activeTab === "financing") && (
            <aside aria-label="Installer review" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-ridge bg-night/50 px-4 py-3">
              <div>
                <p className="font-semibold text-ink">Want an installer to check these numbers?</p>
                <p className="text-sm leading-6 text-ink-muted">Get your report and choose whether an installer may contact you.</p>
              </div>
              <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-sky-200/40 px-4 text-sm font-semibold text-ink hover:border-sky-200"
                onClick={() => {
                  openSection("send");
                  try {
                    trackEvent("installer_review_cta_opened", { placement: activeTab });
                  } catch { /* The form remains usable when analytics is unavailable. */ }
                }}>See report and contact options</button>
            </aside>
          )}
          {activeTab === "overview" ? (
            <ReportOverviewTab
              analysis={analysis}
              onOpenSection={openSection}
              onSelectQuestion={setSelectedAdvisorQuestion}
              selectedQuestion={selectedAdvisorQuestion}
              values={values}
            />
          ) : null}
          {activeTab === "roof" ? (
            <RoofShadeTab
              advisor={values.advisor}
              analysis={analysis}
              values={values}
            >
              <InstallerVisitAgenda selected={visitTopics} onChange={setVisitTopics} schedule={visitSchedule} onSchedule={setVisitSchedule} onReviewOptions={renderReportForm ? () => openSection("send") : undefined} />
            </RoofShadeTab>
          ) : null}
          {activeTab === "panels" ? (
            <PanelsTab
              address={address}
              analysis={analysis}
              monthlyBill={monthlyBill}
              onSelectedInverterTypeChange={onSelectedInverterTypeChange}
              onSelectedPanelIdChange={onSelectedPanelIdChange}
              addBattery={addBattery}
              batteryOption={batteryOption}
              selectedInverterType={selectedInverterType}
              selectedPanelId={selectedPanel.id}
              values={values}
            >
              <BatteryStorageSection addBattery={addBattery} batteryOption={batteryOption}
                onAddBatteryChange={onAddBatteryChange} onBatteryOptionChange={onBatteryOptionChange}
                scenario={backupScenario} onScenarioChange={setBackupScenario} />
            </PanelsTab>
          ) : null}
          {activeTab === "savings" ? (
            <SavingsTab
              showBillPicker={showSavingsBillPicker}
              imageryDate={analysis.imageryDate}
              onMonthlyBillChange={onMonthlyBillChange}
              values={values}
            >
              <SolarBillBreakdown annualKwh={values.annualKwh} monthlyBill={monthlyBill}
                inputs={utilityInputs} onChange={setUtilityInputs} />
              <AnnualUsageMatch analysis={analysis} panel={selectedPanel} currentCount={values.panelCount}
                currentAc={values.annualKwh} maxCount={values.maxPanelCount} draft={usageMatch} onDraft={setUsageMatch}
                onApply={onPanelCountChange} />
              <ScenarioComparison
                baseline={baseline}
                onPin={setBaseline}
                onReview={renderReportForm ? () => openSection("send") : undefined}
                onApply={onApplySetup}
                current={{
                  panelId: selectedPanel.id, inverterType: selectedInverter.id, batteryId: selectedBattery?.id ?? null,
                  module: `${selectedPanel.brand} ${selectedPanel.model}`,
                  inverter: selectedInverter.label,
                  battery: selectedBattery ? `${selectedBattery.brand} ${selectedBattery.model}` : "No battery",
                  monthlyBill, panelCount: values.panelCount, systemKw: values.recommendedKw,
                  installedCost: values.installedCost, annualSavings: values.annualSavings,
                }}
              />
            </SavingsTab>
          ) : null}
          {activeTab === "financing" ? (
            <FinancingTab
              financingMode={financingMode}
              loanTerms={loanTerms}
              onLoanChange={setLoanTerms}
              loanOffer={loanOffer}
              onOfferChange={setLoanOffer}
              leaseQuote={leaseQuote}
              onLeaseChange={setLeaseQuote}
              onFinancingModeChange={setFinancingMode}
              values={values}
            >
              <InstallerQuoteComparison draft={cashQuote} second={secondCashQuote} onSecondChange={setSecondCashQuote} modelRate={values.costPerWatt}
                modeledWatts={values.panelCount * selectedPanel.watts} onChange={setCashQuote} />
            </FinancingTab>
          ) : null}
          <div hidden={activeTab !== "send"}>
            {reportFormOpened ? <SendReportTab sendReportContent={renderReportForm?.(visitTopics)} /> : null}
          </div>
      </div>
    </section>
  );
}

function PanelsTab({
  addBattery,
  address,
  analysis,
  batteryOption,
  monthlyBill,
  children,
  onSelectedInverterTypeChange,
  onSelectedPanelIdChange,
  selectedInverterType,
  selectedPanelId,
  values,
}: {
  addBattery: boolean;
  address: string;
  analysis: RoofAnalysis;
  batteryOption?: string;
  monthlyBill: number;
  children: ReactNode;
  onSelectedInverterTypeChange?: (inverterType: InverterType) => void;
  onSelectedPanelIdChange?: (panelId: string, count?: number) => void;
  selectedInverterType: InverterType;
  selectedPanelId: string;
  values: DashboardValues;
}) {
  const selectedInverter = getInverterOption(selectedInverterType);
  const selectedBattery = addBattery ? getBatteryById(batteryOption) : null;

  return (
    <section id="panel-selection" className="grid min-w-0 scroll-mt-24 gap-4">
      <PanelComparison
        analysis={analysis}
        batteryCost={selectedBattery?.cost ?? 0}
        inverterCostAdderPerWatt={selectedInverter.costAdderPerWatt}
        monthlyBill={monthlyBill}
        onSelect={onSelectedPanelIdChange}
        panelCount={values.panelCount}
        selectedPanel={getPanelById(selectedPanelId)}
      />
      <InverterSelector
        annualSunlightHours={analysis.annualSunlightHours}
        selectedInverterType={selectedInverterType}
        shadeRisk={getRoofShadeRiskLabel(analysis.annualSunlightHours)}
        onSelectedInverterTypeChange={onSelectedInverterTypeChange}
      />

      {children}

      <IncentivesSection
        federalCredit={values.taxCredit}
        stateCredit={calculateArizonaStateSolarCredit(values.selectedPanelFit.systemCost)}
        utility={detectArizonaUtility(address)}
      />
    </section>
  );
}

function PanelFinancialRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/8 py-1.5 last:border-b-0">
      <span>{label}</span>
      <span className="shrink-0 font-semibold text-ink">{value}</span>
    </div>
  );
}

function InverterSelector({
  annualSunlightHours,
  onSelectedInverterTypeChange,
  selectedInverterType,
  shadeRisk,
}: {
  annualSunlightHours: number;
  onSelectedInverterTypeChange?: (inverterType: InverterType) => void;
  selectedInverterType: InverterType;
  shadeRisk: string;
}) {
  const recommendation = getInverterRecommendation(annualSunlightHours);

  return (
    <div className="rounded-card border border-white/10 bg-black/18 p-4">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-sky-100/80">
            Inverter option
          </p>
          <h4 className="mt-1 text-lg font-semibold text-ink">
            Match electronics to roof shade
          </h4>
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-ink-muted">
          Shade risk: {shadeRisk}
        </span>
      </div>
      <div className="mt-4 grid gap-2 md:grid-cols-3">
        {INVERTER_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onSelectedInverterTypeChange?.(option.id)}
            className={`rounded-card border p-3 text-left transition ${
              option.id === selectedInverterType
                ? "border-sky-200/42 bg-sky-200/[0.075]"
                : option.id === recommendation.inverterType
                  ? "border-emerald-200/36 bg-emerald-200/[0.055]"
                : "border-white/10 bg-black/20 hover:bg-white/[0.04]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-ink">{option.label}</p>
              {option.id === recommendation.inverterType ? (
                <span className="rounded-full bg-emerald-300/16 px-2 py-1 text-xs font-bold text-emerald-100">
                  Recommended
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs leading-5 text-ink-dim">{option.brands}</p>
            <p className="mt-2 text-xs font-semibold text-sky-100">
              {option.costAdderPerWatt > 0
                ? `+$${option.costAdderPerWatt.toFixed(2)}/W`
                : "$0/W add-on"}
            </p>
            <p className="mt-1 text-xs leading-5 text-ink-muted">{option.bestFor}</p>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs leading-5 text-ink-dim">
        {recommendation.note} Final equipment selection should be confirmed by the installer.
      </p>
    </div>
  );
}

function getInverterRecommendation(annualSunlightHours: number): {
  inverterType: InverterType;
  note: string;
} {
  if (annualSunlightHours > 1800) {
    return {
      inverterType: "string",
      note: "Low shade detected - string inverter is ideal.",
    };
  }

  if (annualSunlightHours >= 1400) {
    return {
      inverterType: "optimizers",
      note: "Moderate shade - optimizers will improve output.",
    };
  }

  return {
    inverterType: "microinverters",
    note: "Significant shade - microinverters strongly recommended.",
  };
}

function BatteryStorageSection({
  addBattery,
  batteryOption,
  onAddBatteryChange,
  onBatteryOptionChange,
  scenario,
  onScenarioChange,
}: {
  addBattery: boolean;
  batteryOption?: string;
  onAddBatteryChange?: (addBattery: boolean) => void;
  onBatteryOptionChange?: (batteryOption: string) => void;
  scenario: BackupScenario;
  onScenarioChange: (value: BackupScenario) => void;
}) {
  return (
    <section id="battery-storage" className="rounded-card border border-white/10 bg-black/18 p-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold text-sky-100/80">
            Battery backup
          </p>
          <h4 className="mt-1 text-lg font-semibold text-ink">
            Add battery storage?
          </h4>
          <p className="mt-2 text-xs leading-5 text-ink-dim">
            Battery storage can provide backup power during outages. Capacity,
            backup duration, and current incentive eligibility require installer
            and tax-professional confirmation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onAddBatteryChange?.(!addBattery)}
          aria-pressed={addBattery}
          className={`inline-flex min-h-11 min-w-32 items-center justify-center rounded-full px-4 py-3 text-sm font-semibold transition ${
            addBattery
              ? "bg-sky-200 text-slate-950"
              : "border border-white/10 bg-white/[0.06] text-ink-muted hover:bg-white/[0.1]"
          }`}
        >
          {addBattery ? "Battery added" : "Add battery"}
        </button>
      </div>

      {addBattery ? (<>
        <BatteryRuntimePlanner battery={getBatteryById(batteryOption)} scenario={scenario} onChange={onScenarioChange} />
        <div className="mt-4 grid gap-2 md:grid-cols-3">
          {BATTERY_OPTIONS.map((battery) => (
            <BatteryCard
              key={battery.id}
              battery={battery}
              runtime={runtimeLabel(estimateBatteryRuntime(battery, scenario))}
              selected={getBatteryById(batteryOption).id === battery.id}
              onSelect={() => onBatteryOptionChange?.(battery.id)}
            />
          ))}
        </div></>
      ) : null}
    </section>
  );
}

function BatteryCard({
  battery,
  runtime,
  onSelect,
  selected,
}: {
  battery: BatteryOption;
  runtime: string;
  onSelect: () => void;
  selected: boolean;
}) {
  const federalCredit = calculateFederalResidentialSolarCredit(battery.cost);
  const afterCredit = Math.max(battery.cost - federalCredit, 0);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`rounded-card border p-3 text-left transition ${
        selected
          ? "border-sky-200/48 bg-sky-200/[0.08]"
          : "border-white/10 bg-black/20 hover:bg-white/[0.04]"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">
            {battery.brand} {battery.model}
          </p>
          <p className="mt-1 text-xs leading-5 text-ink-dim">{battery.bestFor}</p>
        </div>
        {selected ? (
          <span className="rounded-full bg-sky-200 px-2 py-1 text-xs font-bold text-slate-950">
            Selected
          </span>
        ) : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-ink-dim">
        <PanelFinancialRow label="Capacity" value={`${battery.capacityKwh} kWh`} />
        <PanelFinancialRow label="Scenario runtime" value={runtime} />
        <PanelFinancialRow label="Est. cost" value={formatMoney(battery.cost)} />
        <PanelFinancialRow label="Est. net cost" value={formatMoney(afterCredit)} />
        <PanelFinancialRow label="Limited warranty" value={`Up to ${battery.warrantyYears} yrs`} />
        <PanelFinancialRow label="Power" value={`${battery.powerKw} kW`} />
      </div>
    </button>
  );
}

function IncentivesSection({
  federalCredit,
  stateCredit,
  utility,
}: {
  federalCredit: number;
  stateCredit: number;
  utility: string | null;
}) {
  const totalIncentives = federalCredit + stateCredit;
  const federalCreditRate = getFederalResidentialSolarCreditRate();

  return (
    <section className="rounded-card border border-white/10 bg-black/18 p-4">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-sky-100/80">
            Available incentives
          </p>
          <h4 className="mt-1 text-lg font-semibold text-ink">
            Current modeled tax incentives
          </h4>
        </div>
        <span className="rounded-full border border-emerald-200/16 bg-emerald-200/10 px-3 py-1.5 text-xs font-semibold text-emerald-100">
          Up to {formatMoney(totalIncentives)}
        </span>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <IncentiveCard
          title="Federal residential credit"
          source="Current IRS Section 25D guidance"
          body={
            federalCreditRate > 0
              ? `${Math.round(federalCreditRate * 100)}% modeled credit: ${formatMoney(federalCredit)}. Eligibility requires tax-professional confirmation.`
              : "No federal residential clean-energy credit is modeled for new 2026 expenditures under current IRS guidance. Confirm any project-specific eligibility with a tax professional."
          }
        />
        <IncentiveCard
          title="Arizona State Tax Credit"
          source="ARS 43-1083"
          body="Arizona law provides a nonrefundable residential solar credit equal to 25% of eligible cost, capped at $1,000. Eligibility and tax liability must be confirmed."
        />
        <IncentiveCard
          title="APS / SRP Net Metering"
          source="Utility tariff"
          body="Export compensation and remaining utility charges vary by current utility tariff and rate plan. Confirm them before purchase."
        />
        {utility ? (
          <IncentiveCard
            title={`${utility} program review`}
            source="Current utility tariff required"
            body="Ask the installer and utility to verify current export rates, interconnection charges, and any available storage programs."
          />
        ) : null}
      </div>
      <div className="mt-4 rounded-card border border-emerald-200/24 bg-emerald-300/16 px-4 py-3 text-sm font-semibold text-emerald-50">
        Potential modeled tax credits: {formatMoney(totalIncentives)}. Actual
        eligibility depends on current law and individual tax circumstances.
      </div>
    </section>
  );
}

function IncentiveCard({
  body,
  source,
  title,
}: {
  body: string;
  source: string;
  title: string;
}) {
  return (
    <article className="rounded-card border border-white/8 bg-white/[0.035] p-3">
      <h5 className="text-sm font-semibold text-ink">{title}</h5>
      <p className="mt-2 text-xs leading-5 text-ink-dim">{body}</p>
      <p className="mt-2 text-xs font-semibold text-sky-100/70">
        Source: {source}
      </p>
    </article>
  );
}


function ReportOverviewTab({
  analysis,
  onSelectQuestion,
  onOpenSection,
  selectedQuestion,
  values,
}: {
  analysis: RoofAnalysis;
  onSelectQuestion: (index: number) => void;
  onOpenSection: (tab: DetailTab) => void;
  selectedQuestion: number;
  values: DashboardValues;
}) {
  const { advisor } = values;
  const activeQuestion = advisor.questions[selectedQuestion] ?? advisor.questions[0];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section aria-labelledby="overview-meaning-heading" className="rounded-card border border-ridge bg-night/50 p-4 sm:p-5">
        <h3 id="overview-meaning-heading" className="text-lg font-semibold text-ink">
          What this means for your home
        </h3>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <strong className="text-3xl font-semibold tabular-nums tracking-tight text-sun">{formatMoney(values.monthlySavings)}</strong>
          <span className="text-sm font-medium text-ink">estimated monthly bill savings</span>
        </div>
        <p className="mt-2 text-[0.9375rem] leading-6 text-ink-muted">
          Your utility bill could go from <strong className="text-ink">{formatMoney(values.monthlyBill)}</strong> to{" "}
          <strong className="text-ink">{formatMoney(values.billWithSolar)}</strong> a month on average, before system payments.
          {analysis.solarPanels.length >= values.panelCount && values.panelCount > 0
            ? ` The model uses ${values.panelCount} accepted panel ${values.panelCount === 1 ? "location" : "locations"}`
            : ` The ${values.panelCount}-panel estimate uses the available roof area`} for
          {" "}{formatNumber(values.annualKwh)} kWh of usable electricity in year one.
        </p>
        {values.twentyYearSavings < 0 && (
          <p className="mt-3 border-l-2 border-sun pl-3 text-sm leading-6 text-amber-100">
            A lower bill doesn&rsquo;t cover the estimated cash price over 20 years. This layout would cost about{" "}
            {formatMoney(-values.twentyYearSavings)} more than staying with the utility.
          </p>
        )}
        <button type="button" className="btn btn-quiet mt-2 gap-2" onClick={() => onOpenSection("savings")}>
          See how the bill changes <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="mt-5 border-t border-ridge pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-base font-semibold text-ink">
              Why the readiness score is {advisor.suitability.score}/100
            </h4>
            <span className="tag">{toSentenceCase(advisor.candidateLabel)}</span>
          </div>
          <p className="mt-1 text-sm leading-6 text-ink-dim">
            A modeled score from your roof&rsquo;s usable area, sunlight and shade. It&rsquo;s our
            estimate, not a rating from Google or an installer.
          </p>
          <ul className="mt-3 grid gap-2 text-sm leading-6">
            {advisor.suitability.positiveFactors.slice(0, 3).map((factor) => (
              <li key={factor} className="flex gap-2.5 text-ink-muted">
                <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-gain" />
                {factor}
              </li>
            ))}
            {advisor.suitability.limitingFactors.slice(0, 2).map((factor) => (
              <li key={factor} className="flex gap-2.5 text-ink-muted">
                <span aria-hidden="true" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-sun" />
                {factor}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 border-t border-ridge pt-4">
          <h4 className="text-base font-semibold text-ink">Common questions</h4>
          <div className="mt-3 flex flex-wrap gap-2">
            {advisor.questions.map((item, index) => (
              <button
                key={item.question}
                type="button"
                aria-pressed={index === selectedQuestion}
                onClick={() => onSelectQuestion(index)}
                className={`min-h-11 rounded-full px-3.5 py-2 text-sm font-semibold ${
                  index === selectedQuestion
                    ? "bg-ink text-night"
                    : "border border-ridge text-ink-muted hover:text-ink"
                }`}
              >
                {item.question}
              </button>
            ))}
          </div>
          {activeQuestion ? (
            <p className="mt-3 text-sm leading-6 text-ink-muted">{activeQuestion.answer}</p>
          ) : null}
        </div>
      </section>

      <div className="grid content-start gap-4">
        <section aria-labelledby="overview-longterm-heading" className="rounded-card border border-ridge bg-night/50 p-4 sm:p-5">
          <h3 id="overview-longterm-heading" className="text-lg font-semibold text-ink">
            The longer view
          </h3>
          <dl className="mt-2 divide-y divide-ridge">
            <OverviewStat
              label={values.twentyYearSavings < 0 ? "20-year net loss" : "20-year savings"}
              value={formatMoney(Math.abs(values.twentyYearSavings))}
              note="Utility costs minus solar costs over 20 years. It isn't the yearly savings times 20."
            />
            <OverviewStat label="Annual energy offset" value={`${values.energyOffsetPct}%`}
              note="A share of your estimated electricity use, not the percentage off your bill." />
            <OverviewStat
              label="Payback"
              value={formatPaybackYears(values.paybackYears)}
              note="Years until savings cover the system's net cost."
            />
          </dl>
          <button type="button" onClick={() => onOpenSection("financing")} className="btn btn-quiet w-full">
            Compare ways to pay
          </button>
          <button type="button" onClick={() => onOpenSection("send")} className="btn btn-primary mt-2 w-full">
            Send my full report
          </button>
        </section>

        <details id="scenario-share-disclosure" className="group rounded-card border border-ridge bg-night/50">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-base font-semibold text-ink sm:px-5">
            Share a privacy-safe summary
            <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-dim transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-4 pb-4 sm:px-5 sm:pb-5">
            <RedactedScenarioShareCard
              roofShape={analysis.roofShape}
              shadingRisk={analysis.shadingRisk}
              systemKw={values.recommendedKw}
            />
          </div>
        </details>
      </div>
    </div>
  );
}

function OverviewStat({ label, note, value }: { label: string; note?: string; value: string }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 py-3">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-lg font-semibold text-ink">{value}</dd>
      {note ? <dd className="col-span-2 mt-1 text-xs leading-5 text-ink-dim">{note}</dd> : null}
    </div>
  );
}

function RoofShadeTab({
  advisor,
  analysis,
  children,
  values,
}: {
  advisor: SolarAdvisorProfile;
  analysis: RoofAnalysis;
  children: ReactNode;
  values: DashboardValues;
}) {
  const groups = getRoofOutput(analysis, values.panelCount, values.annualKwh, getPanelDimensionsMeters(values.selectedPanel));
  const assumedHours = analysis.sunlightHoursEstimated || analysis.source !== "solar-api";
  return (
    <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
      <div className="rounded-card border border-white/10 bg-black/20 p-4">
        <p className="text-xs font-semibold text-sky-100/80">
          Roof and sunlight model
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <MiniReadout label="Roof area" source="solar-api" value={`${formatNumber(values.roofAreaSqFt)} sq ft`} />
          <MiniReadout label="Usable roof area" source="solar-api" value={`${formatNumber(values.usableAreaSqFt)} sq ft`} />
          <MiniReadout label="Orientation" source="solar-api" value={values.orientationLabel} />
          <MiniReadout label="Average pitch" source="solar-api" value={`${values.averagePitch}°`} />
          <MiniReadout label={assumedHours ? "Assumed sunlight" : "Peak sun / year"} source={assumedHours ? "estimated" : "solar-api"} value={`${formatNumber(values.sunlightHours)} hrs`} />
          <MiniReadout label="Shade risk" source="estimated" value={capitalize(analysis.shadingRisk)} />
        </div>
        <p className="mt-4 text-sm leading-6 text-ink-dim">
          Usable area is the portion considered for solar. Orientation is the direction
          the main roof faces; pitch is its slope. Select a roof section in 3D for details.
          {assumedHours ? " Sunlight hours are a placeholder, not a site reading." :
            " Peak sun hours describe the sunniest point, not every panel."}
        </p>
        {children}
      </div>
      <div className="rounded-card border border-white/10 bg-black/20 p-4">
        <p className="text-xs font-semibold text-ink-muted">
          Estimated sunlight quality
        </p>
        <p className="mt-2 text-lg font-semibold text-ink">
          {advisor.sunlightQuality.label} / {advisor.sunlightQuality.score}
        </p>
        <p className="mt-3 text-sm leading-6 text-ink-dim">
          {advisor.sunlightQuality.summary}
        </p>
        {groups.length > 0 ? <section aria-labelledby="roof-output-heading" className="mt-4 border-t border-ridge pt-4">
          <h3 id="roof-output-heading" className="text-base font-semibold text-ink">Output by roof direction</h3>
          <p className="mt-1 text-sm text-ink-dim">
            {formatNumber(values.annualKwh)} kWh estimated in year one across {values.panelCount} {values.panelCount === 1 ? "panel" : "panels"}.
          </p>
          <ul className="mt-4 grid gap-4 text-sm tabular-nums">
            {groups.map(group => (
              <li key={group.label}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                  <span className="font-semibold text-ink">{group.label} <span className="font-normal text-ink-dim">({group.panels} {group.panels === 1 ? "panel" : "panels"})</span></span>
                  <span className="text-sky-100">{formatNumber(group.annualKwh)} kWh ({group.percent || "<1"}%)</span>
                </div>
                <div aria-hidden="true" className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-sky-300" style={{ width: `${100 * group.annualKwh / values.annualKwh}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-5 text-ink-dim">Each share uses the modeled yield of the selected positions. A bigger share can mean more panels, not better sunlight.</p>
        </section> : <div className="mt-4 grid gap-2">
          {advisor.sunlightQuality.segments.slice(0, 3).map((segment) => (
            <MiniReadout
              key={segment.label}
              label={segment.label}
              source="estimated"
              value={`${segment.score}/100`}
            />
          ))}
        </div>}
      </div>
    </div>
  );
}

function SavingsTab({
  children,
  imageryDate,
  onMonthlyBillChange,
  showBillPicker,
  values,
}: {
  children: ReactNode;
  imageryDate?: string | null;
  onMonthlyBillChange?: (monthlyBill: number) => void;
  showBillPicker: boolean;
  values: DashboardValues;
}) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section aria-labelledby="savings-bill-heading" className="rounded-card border border-ridge bg-night/50 p-4 sm:p-5">
          <h3 id="savings-bill-heading" className="text-lg font-semibold text-ink">
            Your monthly bill
          </h3>
          {showBillPicker && onMonthlyBillChange ? (
            <div className="mt-3">
              <label htmlFor="savings-monthly-bill" className="field-label">
                Monthly electric bill
              </label>
              <select
                id="savings-monthly-bill"
                value={values.monthlyBill}
                onChange={(event) => onMonthlyBillChange(Number(event.target.value))}
                className="field-input mt-2 font-semibold"
              >
                {billOptionsIncluding(values.monthlyBill).map((value) => (
                  <option key={value} value={value} className="bg-night">
                    {formatMoney(value)}
                  </option>
                ))}
              </select>
            </div>
          ) : onMonthlyBillChange ? (
            <ExactBillEditor currentBill={values.monthlyBill} onApply={onMonthlyBillChange} />
          ) : (
            <p className="mt-1 text-sm leading-6 text-ink-dim">
              Based on a {formatMoney(values.monthlyBill)} average bill.
            </p>
          )}
          {showBillPicker && onMonthlyBillChange && (
            <details className="mt-2">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-sky-200">Enter a different amount</summary>
              <ExactBillEditor currentBill={values.monthlyBill} onApply={onMonthlyBillChange} />
            </details>
          )}
          {onMonthlyBillChange && <BillAverageCalculator currentBill={values.monthlyBill} onApply={onMonthlyBillChange} />}
          <BillComparisonCard values={values} />
        </section>
        <section aria-labelledby="savings-time-heading" className="rounded-card border border-ridge bg-night/50 p-4 sm:p-5">
          <h3 id="savings-time-heading" className="text-lg font-semibold text-ink">
            Savings over time
          </h3>
          <div className="mt-3">
            <EstimateTable rows={values.savingsRows} />
          </div>
          <p className="mt-3 text-xs leading-5 text-ink-dim">
            Annual savings is a first-year estimate. The 20-year figures compare what you&rsquo;d pay the
            utility with and without solar; they aren&rsquo;t the yearly savings times 20. Payback is the
            time for savings to cover the system&rsquo;s net cost, not a loan term.
          </p>
        </section>
      </div>
      {children}
      <HowThisWasCalculated imageryDate={imageryDate} values={values} />
    </div>
  );
}

/** Every input behind the savings figures, in plain language, with sources. */
function HowThisWasCalculated({
  imageryDate,
  values,
}: {
  imageryDate?: string | null;
  values: DashboardValues;
}) {
  const imageryMonth = formatImageryMonth(imageryDate);
  const rows: Array<{ term: string; detail: ReactNode }> = [
    {
      term: "Solar production",
      detail: <>{formatNumber(values.annualKwh)} kWh per year from {values.panelCount} panels.
        {" "}We use {AC_OUTPUT_FACTOR * 100}% of panel output for usable electricity, following the{" "}
        <a className="text-sky-200 underline underline-offset-4" href={AC_OUTPUT_SOURCE} target="_blank" rel="noreferrer">US Solar API method</a>.</>,
    },
    {
      term: "Electricity price",
      detail: <>${ARIZONA_AVG_RATE_PER_KWH.toFixed(3)} per kWh, rounded from the{" "}
        <a className="text-sky-200 underline underline-offset-4" href={ARIZONA_RATE_SOURCE.url}
          target="_blank" rel="noreferrer">{ARIZONA_RATE_SOURCE.label}</a>.</>,
    },
    {
      term: "Power sent to the grid",
      detail: (
        <>
          Credited at ${ARIZONA_EXPORT_CREDIT_PER_KWH.toFixed(5)} per kWh (
          <a
            className="text-sky-200 underline decoration-sky-200/40 underline-offset-4 hover:text-ink"
            href={ARIZONA_EXPORT_CREDIT_SOURCE.url}
            rel="noreferrer"
            target="_blank"
          >
            {ARIZONA_EXPORT_CREDIT_SOURCE.label}
          </a>
          )
        </>
      ),
    },
    {
      term: "Fixed charge",
      detail: `We assume $${ARIZONA_FIXED_MONTHLY_CHARGE} a month for the basic service charge. Your utility and rate plan may differ.`,
    },
    {
      term: "Solar used at home",
      detail: `Up to ${Math.round(SOLAR_SELF_CONSUMPTION_SHARE * 100)}% of production is used as it's made; the rest goes to the grid. Battery storage is not modeled as extra savings.`,
    },
    {
      term: "Installed cost",
      detail: `$${values.costPerWatt.toFixed(2)} per watt${values.batteryCost ? " plus " + formatMoney(values.batteryCost) + " for storage" : ""} before incentives`,
    },
    {
      term: "Roof imagery",
      detail: imageryMonth ? `Aerial photos taken ${imageryMonth}` : "Google didn't report when the photos were taken",
    },
  ];

  return (
    <section
      aria-labelledby="how-calculated-heading"
      className="rounded-card border border-ridge bg-night/50 p-4 sm:p-5"
    >
      <h3 id="how-calculated-heading" className="text-lg font-semibold text-ink">
        How this estimate was calculated
      </h3>
      <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.term}>
            <dt className="text-sm font-semibold text-ink">{row.term}</dt>
            <dd className="mt-0.5 text-sm leading-6 text-ink-muted">{row.detail}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs leading-5 text-ink-dim">
        Roof shape, sunlight and panel positions come from Google&rsquo;s Solar data for this address. Savings
        and costs are our estimates from the figures above, so an installer&rsquo;s quote will differ.
      </p>
    </section>
  );
}

/** "2023-09-26" → "September 2023"; null when the date is missing or malformed. */
function formatImageryMonth(imageryDate?: string | null) {
  const match = imageryDate?.match(/^(\d{4})-(\d{2})/);
  if (!match) {
    return null;
  }
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    return null;
  }
  return new Date(Date.UTC(Number(match[1]), month - 1, 1)).toLocaleString("en-US", {
    month: "long",
    timeZone: "UTC",
    year: "numeric",
  });
}

function BillComparisonCard({ values }: { values: DashboardValues }) {
  const currentBill = Math.max(values.monthlyBill, 1);
  const withSolar = Math.max(values.billWithSolar, 0);
  const solarPct = clamp((withSolar / currentBill) * 100, 0, 100);

  return (
    <div className="mt-4">
      <div className="grid gap-3">
        <BillBar label="Current bill" tone="cost" value={currentBill} widthPct={100} />
        <BillBar label="With solar" tone="gain" value={withSolar} widthPct={solarPct} />
      </div>
      <p className="mt-3 text-sm font-semibold text-ink">
        You&rsquo;d save about {formatMoney(values.monthlySavings)} a month
      </p>
    </div>
  );
}

function BillBar({
  label,
  tone,
  value,
  widthPct,
}: {
  label: string;
  tone: "cost" | "gain";
  value: number;
  widthPct: number;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-sm text-ink-muted">
        <span>{label}</span>
        <span className="font-semibold text-ink">{formatMoney(value)}</span>
      </div>
      <div className="mt-1.5 h-2.5 rounded-full bg-raised">
        <div
          className={`h-full rounded-full ${tone === "gain" ? "bg-gain" : "bg-cost"}`}
          style={{ width: `${Math.max(4, widthPct)}%` }}
        />
      </div>
    </div>
  );
}

function CashPriceRange({ values }: { values: DashboardValues }) {
  const { scenarios, breakEvenPrice } = compareCashPrices({
    annualSavings: values.annualSavings,
    monthlyBill: values.monthlyBill,
    watts: values.panelCount * values.selectedPanel.watts,
    inverterAdderPerWatt: values.inverterCostAdderPerWatt,
    batteryCost: values.batteryCost,
  });
  return (
    <section className="mt-4 rounded-control border border-ridge bg-night/60 p-3" aria-labelledby="cash-sensitivity">
      <h4 id="cash-sensitivity" className="font-semibold text-ink">How much does the price matter?</h4>
      <table className="mt-3 w-full text-right text-sm tabular-nums">
        <thead className="text-xs text-ink-muted">
          <tr>
            <th scope="col" className="pb-2 text-left">Scenario</th>
            <th scope="col" className="pb-2">Cash cost</th>
            <th scope="col" className="pb-2">20-year net</th>
          </tr>
        </thead>
        <tbody>
          {scenarios.map(({ label, price, net }) => (
            <tr key={label} className={`border-t border-ridge ${label === "Estimate" ? "bg-sky-200/5 font-bold" : ""}`}>
              <th scope="row" className="py-2.5 text-left font-medium text-ink-muted">{label}</th>
              <td className="text-ink">{formatMoney(price)}</td>
              <td className={net < 0 ? "text-cost" : "text-ink"}>{net > 0 ? "+" : ""}{formatMoney(net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 border-t border-ridge pt-3 text-sm leading-6 text-ink">
        {breakEvenPrice > 0 ? <>A total cash price of <strong>{formatMoney(breakEvenPrice)}</strong> breaks even in 20 years at this level of bill savings.</>
          : "There are no modeled bill savings to recover a cash purchase."}
      </p>
      <p className="mt-2 text-xs leading-5 text-ink-muted">
        Scaled from <a href={ARIZONA_INSTALLED_COST_MARKET.sourceUrl} target="_blank" rel="noreferrer"
          className="text-sky-200 underline underline-offset-4">Arizona market prices</a> ({ARIZONA_INSTALLED_COST_MARKET.asOf}).
        Includes your selected equipment{values.batteryCost ? " and storage" : ""}. Flat annual savings,
        before incentives, maintenance and the time value of money. Not a quote.
      </p>
    </section>
  );
}

function MonthlyCostComparison({ values, leasePrice, loanPayment, downPayment, loanTerms, mode }: {
  values: DashboardValues;
  leasePrice: number | null;
  loanPayment: number;
  downPayment: number;
  loanTerms: LoanTerms;
  mode: FinancingMode;
}) {
  const remaining = Math.max(0, values.monthlyBill - values.annualSavings / 12);
  const options = [
    { key: "current", label: "Today", total: values.monthlyBill, note: "Electricity only" },
    { key: "buy", label: "Buy", total: remaining, note: `${formatMoney(values.netCostAfterCredit)} up front` },
    { key: "loan", label: "Loan", total: remaining + loanPayment, note: `${formatMoney(downPayment)} down · ${loanTerms.loanRate}% APR · ${loanTerms.loanTermYears} yr` },
    { key: "lease", label: "Lease / PPA", total: leasePrice === null ? null : remaining + leasePrice, note: leasePrice === null ? "Add your monthly price in Lease" : "Check upfront fees with the provider" },
  ];
  const scale = Math.max(1, ...options.map(({ total }) => total ?? 0));
  return (
    <section className="rounded-card border border-ridge bg-night/60 p-4" aria-labelledby="compare-monthly">
      <h4 id="compare-monthly" className="text-lg font-semibold text-ink">Monthly costs in year one</h4>
      <p className="mt-1 text-sm leading-6 text-ink-muted">Remaining electric bill plus payments, rounded after adding. Upfront costs are separate.</p>
      <dl className="mt-4 grid gap-4">
        {options.map(({ key, label, total, note }) => (
          <div key={key} className="grid grid-cols-[1fr_auto] items-baseline gap-x-2 gap-y-1">
            <dt className={key === mode ? "font-bold text-sky-200" : "font-medium text-ink"}>
              {label}{key === mode ? <span className="sr-only"> (selected)</span> : null}
            </dt>
            <dd className="text-right font-semibold tabular-nums text-ink">{total === null ? "No quote" : `${formatMoney(total)}/mo`}</dd>
            {total !== null ? (
              <dd aria-hidden="true" className="col-span-2 h-2 overflow-hidden rounded-full bg-white/10">
                <div style={{ width: `${100 * total / scale}%` }}
                  className={`h-full rounded-full ${key === mode ? "bg-sky-200" : "bg-white/40"}`} />
              </dd>
            ) : null}
            <dd className="col-span-2 text-xs leading-5 text-ink-muted">{note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 border-t border-ridge pt-3 text-xs leading-5 text-ink-muted">
        Loan terms and lease prices stay in this estimate only. Your report uses a cash purchase.
      </p>
    </section>
  );
}

function FinancingTab({
  loanOffer,
  onOfferChange,
  children,
  financingMode,
  loanTerms,
  onLoanChange,
  leaseQuote,
  onLeaseChange,
  onFinancingModeChange,
  values,
}: {
  children: ReactNode;
  financingMode: FinancingMode;
  loanTerms: LoanTerms;
  onLoanChange: (value: LoanTerms) => void;
  loanOffer: LoanOffer;
  onOfferChange: (value: LoanOffer) => void;
  leaseQuote: ProviderQuotes;
  onLeaseChange: (value: ProviderQuotes) => void;
  onFinancingModeChange: (value: FinancingMode) => void;
  values: DashboardValues;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const { downPaymentPct, loanRate, loanTermYears } = loanTerms;
  const { downPaymentAmount, monthlyLoanPayment, scheduledLoanPayments, totalSolarPayments,
    interest, monthsAfterYear20, paymentsAfterYear20 } =
    calculateLoanScenario(values.installedCost, loanTerms);
  const provider = evaluateProviderQuote(leaseQuote, values.annualKwh, values.annualSavings);
  const leasePrice = provider.monthly;
  const netMonthly = values.annualSavings / 12 - monthlyLoanPayment;
  const loanCosts = calculateTwentyYearSolarCosts({
    annualSavings: values.annualSavings,
    monthlyBill: values.monthlyBill,
    totalSolarPayments,
  });
  const selectedNetBenefit = financingMode === "lease"
    ? provider.contract?.netSavings ?? null
    : financingMode === "loan" ? loanCosts.totalSavings : values.twentyYearSavings;
  const comparisonYears = financingMode === "lease" ? provider.contract?.years : 20;
  const hasNetLoss = selectedNetBenefit !== null && selectedNetBenefit < 0;
  const currentScenarioValue = financingMode === "loan"
    ? `${downPaymentPct}% down, ${loanRate}% APR, ${loanTermYears}-year term`
    : financingMode === "buy"
      ? `Cash purchase, ${formatMoney(values.netCostAfterCredit)} estimated net cost`
      : leasePrice === null ? "Enter your provider's quote for a comparison"
        : `Lease or PPA: ${formatMoney(leasePrice, 2)}/mo in year one`;
  const financingRows = financingMode === "loan"
    ? [
        { label: "Down payment", source: "illustrative" as const, value: downPaymentAmount },
        {
          label: `Scheduled loan payments (${loanTermYears} years)`,
          source: "illustrative" as const,
          value: scheduledLoanPayments,
        },
        {
          label: `20-year cost with solar (includes full ${loanTermYears}-year loan)`,
          source: "illustrative" as const,
          value: loanCosts.totalCostWithSolar,
        },
        { label: "Total 20-year cost without solar", source: "modeled" as const, value: loanCosts.totalCostWithoutSolar },
        { label: "Total 20-year savings", source: "illustrative" as const, value: loanCosts.totalSavings },
      ]
    : values.financingRows;
  const financingAssumptions = [
    { label: "Current scenario", value: currentScenarioValue },
    ...(financingMode === "loan"
      ? [{
          label: "20-year comparison",
          value: `Includes the full ${loanTermYears}-year loan payment obligation`,
        }]
      : []),
    ...values.financingAssumptions,
  ];

  return (
    <div
      id="financing-calculator"
      className="grid scroll-mt-24 items-start gap-4 lg:grid-cols-2"
    >
      <div className="rounded-card border border-white/10 bg-black/20 p-4">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-sky-100/78">
              Financing comparison
            </p>
            <h3 className="mt-2 text-lg font-semibold text-ink">
              Illustrative financing scenarios
            </h3>
          </div>
          <span className="rounded-full border border-amber-200/20 bg-amber-200/10 px-3 py-1.5 text-xs font-semibold text-amber-100">
            Not a loan offer
          </span>
        </div>
        <div className="grid grid-cols-3 rounded-full border border-white/10 bg-black/24 p-1">
          {(["buy", "lease", "loan"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={financingMode === mode}
              onClick={() => onFinancingModeChange(mode)}
              className={`min-h-11 rounded-full px-3 py-2 text-sm font-semibold ${
                financingMode === mode
                  ? "bg-ink text-night"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              {mode === "buy" ? "Buy" : mode === "lease" ? "Lease" : "Loan"}
            </button>
          ))}
        </div>
        <p className="mt-4 text-sm leading-7 text-ink-muted">
          {financingCopy[financingMode]}
        </p>
        {financingMode === "buy" ? <CashPriceRange values={values} /> : null}
        {financingMode === "loan" ? (
          <div className="mt-4 grid gap-3 rounded-card border border-white/10 bg-slate-950/35 p-3">
            <SliderField
              label="Down payment"
              max={30}
              min={0}
              suffix="%"
              value={downPaymentPct}
              onChange={(value) => onLoanChange({ ...loanTerms, downPaymentPct: value })}
            />
            <SliderField
              label="APR"
              max={8.99}
              min={3.99}
              step={0.1}
              suffix="%"
              value={loanRate}
              onChange={(value) => onLoanChange({ ...loanTerms, loanRate: value })}
            />
            <label className="grid gap-1 text-xs text-ink-dim">
              <span className="font-semibold">
                Term
              </span>
              <select
                aria-label="Term"
                value={loanTermYears}
                onChange={(event) => onLoanChange({ ...loanTerms, loanTermYears: Number(event.target.value) })}
                className="min-h-11 rounded-control border border-white/12 bg-black/35 px-3 py-2 text-base font-semibold text-ink"
              >
                {[10, 15, 20, 25].map((term) => (
                  <option key={term} value={term} className="bg-slate-950">
                    {term} years
                  </option>
                ))}
              </select>
            </label>
            <div className="rounded-card border border-white/8 bg-black/24 p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-ink-dim">Monthly loan payment</span>
                <span className="font-semibold text-ink">
                  {formatMoney(monthlyLoanPayment)}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-ink-dim">Remaining electric bill</span>
                <span className="font-semibold text-ink">{formatMoney(values.billWithSolar)}</span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-ridge pt-3">
                <span className="text-ink">Together in year one</span>
                <span className="font-semibold text-ink">{formatMoney(values.monthlyBill - netMonthly)}/mo</span>
              </div>
              <p
                className={`mt-3 rounded-full px-3 py-2 text-center text-xs font-semibold ${
                  netMonthly >= 0
                    ? "bg-emerald-300/14 text-emerald-100"
                    : "bg-amber-300/14 text-amber-100"
                }`}
              >
                {Math.abs(netMonthly) < 0.5 ? "About the same as your bill today"
                  : `${formatMoney(Math.abs(netMonthly))}/mo ${netMonthly > 0 ? "less" : "more"} than today`}
              </p>
              <p className="mt-2 text-xs leading-5 text-ink-muted">
                {formatMoney(downPaymentAmount)} up front. About {formatMoney(interest)} in interest
                over {loanTermYears} years, excluding fees.
              </p>
              {monthsAfterYear20 > 0 && (
                <p className="mt-2 text-xs leading-5 text-amber-100">
                  After year 20: {monthsAfterYear20} payments totaling {formatMoney(paymentsAfterYear20)}.
                  The comparison includes these payments, but no savings after year 20.
                </p>
              )}
            </div>
            <button type="button" className="min-h-11 text-sm font-semibold text-sky-200 underline underline-offset-4"
              onClick={() => onLoanChange(DEFAULT_LOAN_TERMS)}>Reset loan terms</button>
          </div>
        ) : null}
        {financingMode === "loan" && (
          <LoanOfferCheck draft={loanOffer} onChange={onOfferChange} annualSavings={values.annualSavings}
            layout={`${values.panelCount} panels, ${values.recommendedKw} kW`} />
        )}
        {financingMode === "lease" ? (
          <ProviderQuoteCheck annualSavings={values.annualSavings} annualKwh={values.annualKwh}
            quotes={leaseQuote} result={provider} onChange={onLeaseChange} />
        ) : null}
        <p className="mt-3 text-xs leading-5 text-amber-100/78">
          Financing values are illustrative only. Final pricing, eligibility,
          incentives, APR, dealer fees, and terms require installer, lender, and
          tax-professional confirmation. No federal residential credit is assumed
          for new 2026 expenditures under current IRS guidance.
        </p>
        {financingMode === "buy" ? children : null}
      </div>
      <div className="grid min-w-0 gap-3">
        <MonthlyCostComparison
          values={values}
          leasePrice={leasePrice}
          loanPayment={monthlyLoanPayment}
          downPayment={downPaymentAmount}
          loanTerms={loanTerms}
          mode={financingMode}
        />
        <div
          aria-label="Current financing scenario"
          aria-live="polite"
          className="rounded-card border border-sky-200/15 bg-sky-200/[0.06] p-3"
        >
          <p className="text-xs font-semibold text-sky-100/80">
            Current scenario
          </p>
          <p className="mt-2 text-sm leading-6 text-ink-muted">
            {formatMoney(values.monthlyBill)}/mo bill, {values.panelCount} panels ({values.recommendedKw.toFixed(1)} kW), {values.selectedPanel.brand} {values.selectedPanel.model}
          </p>
          <p className="mt-1 text-sm font-semibold leading-6 text-ink">
            {financingMode === "loan" ? "Loan: " : ""}{currentScenarioValue}
          </p>
        </div>
        <div className="grid gap-2">
          {financingMode === "buy" ? (
            <>
              <MiniReadout label="System cost" source="illustrative" value={formatMoney(values.installedCost)} />
              {values.taxCredit > 0 ? (
                <MiniReadout label="Modeled federal credit" source="illustrative" value={formatMoney(values.taxCredit)} />
              ) : null}
              <MiniReadout
                label="Modeled payback"
                note="Estimated time for modeled savings to cover the current net system cost; it is not the loan term."
                source="modeled"
                value={formatPaybackYears(values.paybackYears)}
              />
            </>
          ) : null}
          <MiniReadout
            label={selectedNetBenefit === null ? "Contract outcome" :
              `${comparisonYears}-year ${hasNetLoss ? "net loss" : "net savings"}`}
            note={
              financingMode === "loan"
                ? `20-year comparison includes the full ${loanTermYears}-year loan payment obligation.`
                : financingMode === "lease"
                  ? provider.contract
                    ? "Based on your entered term, provider payments and upfront amount. Generation and annual dollar savings held flat."
                    : "Enter your term, annual increase and upfront cost in Check the full contract."
                : hasNetLoss
                  ? "This option costs more than utility-only power under the current assumptions. Consider a smaller system or different financing."
                  : undefined
            }
            source="illustrative"
            value={
              selectedNetBenefit === null
                ? "Not modeled without provider terms"
                : formatMoney(Math.abs(selectedNetBenefit))
            }
          />
        </div>
        <button
          type="button"
          aria-controls="financing-assumptions"
          aria-expanded={showDetails}
          onClick={() => setShowDetails((current) => !current)}
          className="min-h-11 rounded-full border border-white/10 bg-white/[0.06] px-4 py-3 text-sm font-semibold text-ink-muted transition hover:bg-white/[0.1] hover:text-ink"
        >
          {showDetails ? "Hide assumptions and exclusions" : "View assumptions and exclusions"}
        </button>
        {showDetails ? (
          <div id="financing-assumptions" className="grid gap-4">
            {financingMode === "lease" ? (
              <p className="rounded-card border border-amber-200/15 bg-amber-300/8 p-4 text-sm leading-6 text-amber-50/80">
                Provider totals use your quoted year-one price and compound the annual increase once per year.
                Review production guarantees, buyouts, transfer rules and other fees in the actual contract.
              </p>
            ) : (
              <EstimateTable rows={financingRows} />
            )}
            <AssumptionTable rows={financingAssumptions} />
          </div>
        ) : null}
      </div>
    </div>
  );
}


function SliderField({
  label,
  max,
  min,
  onChange,
  step = 1,
  suffix,
  value,
}: {
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  step?: number;
  suffix: string;
  value: number;
}) {
  return (
    <label className="block text-xs text-ink-dim">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">{label}</span>
        <span className="font-semibold text-ink">
          {value}{suffix}
        </span>
      </div>
      <input
        aria-label={label}
        aria-valuetext={`${value}${suffix}`}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="min-h-11 w-full accent-sky-300"
      />
    </label>
  );
}

function SendReportTab({
  sendReportContent,
}: {
  sendReportContent?: ReactNode;
}) {
  return (
    <div id="generate-report" className="scroll-mt-24">
      {sendReportContent ?? (
        <div className="rounded-card border border-white/10 bg-black/20 p-5">
          <h3 className="text-xl font-semibold text-ink">Send My Full Report</h3>
          <p className="mt-2 text-sm leading-6 text-ink-muted">
            The quote request form is unavailable in this preview, but the report model is ready.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Where a number came from is explained once, in "How this estimate was
 * calculated". The only per-number marker kept is "Example", because an
 * illustrative figure (loan terms, lease pricing) must never read as a quote.
 */
function SourceBadge({ source }: { source: MetricSource }) {
  if (source !== "illustrative") {
    return null;
  }

  return (
    <span title="Example scenario only; not a quote or offer" className="tag shrink-0">
      Example
    </span>
  );
}

function MiniReadout({
  label,
  note,
  source,
  value,
}: {
  label: string;
  note?: string;
  source: MetricSource;
  value: string;
}) {
  return (
    <div className="rounded-control bg-night/60 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">{label}</p>
        <SourceBadge source={source} />
      </div>
      <p className="mt-1 text-base font-semibold text-ink">{value}</p>
      {note ? <p className="mt-1 text-xs leading-5 text-ink-dim">{note}</p> : null}
    </div>
  );
}

function EstimateTable({
  rows,
}: {
  rows: Array<{ label: string; source: MetricSource; value: number }>;
}) {
  return (
    <div className="overflow-hidden rounded-card border border-white/10 bg-black/20">
      {rows.map((row) => (
        <div
          key={row.label}
          className="grid gap-1 border-b border-white/8 px-4 py-3 last:border-b-0 sm:grid-cols-[1fr_auto] sm:items-center"
        >
          <span className="flex flex-wrap items-center gap-2 text-sm text-ink-dim">
            {row.label}
            <SourceBadge source={row.source} />
          </span>
          <span className="text-base font-semibold text-ink">
            {formatMoney(row.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

function AssumptionTable({
  rows,
}: {
  rows: Array<{ label: string; value: string }>;
}) {
  return (
    <div className="mt-4 overflow-hidden rounded-card border border-white/10 bg-black/20">
      <div className="border-b border-white/8 px-3 py-2">
        <p className="text-xs font-semibold text-ink-muted">
          Estimate assumptions
        </p>
      </div>
      {rows.map((row) => (
        <div
          key={row.label}
          className="grid gap-1 border-b border-white/8 px-3 py-2.5 last:border-b-0 sm:grid-cols-[1fr_auto]"
        >
          <span className="text-xs text-ink-dim">{row.label}</span>
          <span className="text-xs font-semibold text-ink">{row.value}</span>
        </div>
      ))}
    </div>
  );
}

type DashboardValues = ReturnType<typeof buildDashboardValues>;

function buildDashboardValues(
  analysis: RoofAnalysis,
  monthlyBill: number,
  activePanelCount?: number,
  selectedPanel: SolarPanel = getPanelById(),
  inverterCostAdderPerWatt = 0,
  selectedBattery: BatteryOption | null = null
) {
  const activeEstimate = buildActiveSolarEstimate({
    analysis,
    batteryCost: selectedBattery?.cost,
    inverterCostAdderPerWatt,
    monthlyBill,
    selectedPanel,
    selectedPanelCount: activePanelCount,
  });
  const {
    annualKwh,
    annualSavings,
    baseMetrics,
    billWithSolar,
    energyOffsetPct,
    excludedCandidateCount,
    installedCost,
    maxPanelCount,
    monthlySavings,
    netCostAfterCredit,
    panelCount,
    paybackYears,
    recommendedPanelCount,
    remainingPanelCapacity,
    selectedPanelFit,
    systemKw,
    taxCredit,
    twentyYearCashCosts,
  } = activeEstimate;
  const panelAdjustedMetrics = getActiveEstimateMetrics(activeEstimate);
  const advisor = buildSolarAdvisorProfile(
    buildSolarAdvisorInputFromAnalysis(
      {
        ...analysis,
        annualKwh,
        annualSavingsUSD: annualSavings,
        panelCapacityWatts: selectedPanel.watts,
        panelCount,
        systemKw,
      },
      panelAdjustedMetrics,
      monthlyBill
    )
  );
  const usableAreaSqFt = Math.round(baseMetrics.usableRoofAreaM2 * 10.7639);
  const recommendedKw = systemKw;
  const azRatePerKwh = ARIZONA_AVG_RATE_PER_KWH;
  const panelAreaSqFt = getPanelAreaM2(selectedPanel) * 10.7639;
  const installationSqFt = Math.round(panelCount * panelAreaSqFt);
  const carbonFactorKgPerMwh =
    analysis.carbonOffsetFactorKgPerMwh && analysis.carbonOffsetFactorKgPerMwh > 0
      ? analysis.carbonOffsetFactorKgPerMwh
      : 390;
  const carbonMetricTons = roundTo(
    ((annualKwh / 1000) * carbonFactorKgPerMwh * 2.205) / 2205,
    1
  );
  const carsRemoved = roundTo(carbonMetricTons / 4.6, 1);
  const treesEquivalent = roundTo(carbonMetricTons * 16.7, 1);
  const federalCreditRate = getFederalResidentialSolarCreditRate();
  const utilityEscalationRate = DEFAULT_UTILITY_ESCALATION;
  const batteryCost = selectedBattery?.cost ?? 0;

  return {
    advisor,
    annualKwh,
    annualSavings,
    costPerWatt: selectedPanel.installedCostPerWatt + inverterCostAdderPerWatt,
    inverterCostAdderPerWatt,
    carbonMetricTons,
    carsRemoved,
    financingRows: [
      { label: "Up-front cost of installation", source: "illustrative" as const, value: netCostAfterCredit },
      { label: "Total 20-year cost with solar", source: "illustrative" as const, value: twentyYearCashCosts.totalCostWithSolar },
      { label: "Total 20-year cost without solar", source: "modeled" as const, value: twentyYearCashCosts.totalCostWithoutSolar },
      { label: "Total 20-year savings", source: "illustrative" as const, value: twentyYearCashCosts.totalSavings },
    ],
    financingAssumptions: [
      { label: "Arizona electricity rate", value: `$${azRatePerKwh.toFixed(3)}/kWh` },
      {
        label: "Installed cost basis",
        value: `$${(selectedPanel.installedCostPerWatt + inverterCostAdderPerWatt).toFixed(2)}/W${
          selectedBattery ? ` + ${formatMoney(batteryCost)} battery` : ""
        }`,
      },
      { label: "Utility escalation", value: `${Math.round(utilityEscalationRate * 100)}% / yr` },
      {
        label: "Modeled federal residential credit",
        value:
          federalCreditRate > 0
            ? `${Math.round(federalCreditRate * 100)}% (eligibility not guaranteed)`
            : "0% for new 2026 expenditures under current IRS guidance",
      },
      { label: "Fixed monthly charge", value: `$${ARIZONA_FIXED_MONTHLY_CHARGE}/mo stays on the bill; demand charges are not modeled` },
      { label: "Production degradation", value: "Not modeled; installer production warranty required" },
      { label: "Export credit", value: `$${ARIZONA_EXPORT_CREDIT_PER_KWH.toFixed(5)}/kWh (${ARIZONA_EXPORT_CREDIT_SOURCE.label})` },
      { label: "Dealer or origination fees", value: "Not modeled; confirm with the lender or installer" },
      { label: "Maintenance and replacement reserve", value: "Not modeled; verify warranty and long-term service terms" },
    ],
    installationSqFt,
    roofAreaSqFt: Math.round(baseMetrics.grossRoofAreaM2 * 10.7639),
    averagePitch: baseMetrics.avgPitchDeg,
    orientationLabel: baseMetrics.primaryOrientationLabel,
    energyOffsetPct,
    batteryCost,
    installedCost,
    maxPanelCount,
    monthlyBill,
    monthlySavings,
    billWithSolar,
    netCostAfterCredit,
    panelCount,
    paybackYears,
    recommendedKw,
    recommendedPanelCount,
    excludedCandidateCount,
    remainingPanelCapacity,
    selectedPanelFit,
    selectedPanel,
    selectedBattery,
    savingsRows: [
      { label: "First-year bill savings", source: "user-adjusted" as const, value: annualSavings },
      { label: "Total 20-year cost with solar", source: "illustrative" as const, value: twentyYearCashCosts.totalCostWithSolar },
      { label: "Total 20-year cost without solar", source: "modeled" as const, value: twentyYearCashCosts.totalCostWithoutSolar },
      { label: "Total 20-year cash savings", source: "modeled" as const, value: twentyYearCashCosts.totalSavings },
    ],
    sunlightHours: analysis.annualSunlightHours,
    totalSavings: twentyYearCashCosts.totalSavings,
    treesEquivalent,
    twentyYearSavings: twentyYearCashCosts.totalSavings,
    taxCredit,
    usableAreaSqFt,
  };
}

function formatMoney(value: number, decimals = 0) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: decimals,
  }).format(value);
}

function formatPaybackYears(value: number) {
  return Number.isFinite(value) && value > 0
    ? `${value.toFixed(1)} years`
    : "Not available";
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(value);
}

function roundTo(value: number, precision: number) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

/** "Good Candidate" -> "Good candidate", to match the sentence-case labels around it. */
function toSentenceCase(value: string) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase() : value;
}

function capitalize(value: string) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
