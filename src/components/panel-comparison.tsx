import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { formatCurrency as money } from "@/lib/number-format";
import {
  buildPanelScenarios,
  exampleHotModuleWatts,
  PANEL_COLUMNS,
  panelValue,
  sortPanelScenarios,
  type PanelComparisonInput,
  type PanelScenario,
  type PanelSortKey,
} from "@/lib/panel-comparison";
import { ARIZONA_INSTALLED_COST_MARKET as market } from "@/lib/solar-assumptions";
import { getShortPanelName, type SolarPanel } from "@/lib/solarPanels";

type PanelComparisonProps = PanelComparisonInput & {
  selectedPanel: SolarPanel;
  onSelect?: (id: string, count?: number) => void;
};

const link = "inline-flex min-h-11 items-center text-sm font-semibold text-sky-200 underline underline-offset-4";
const tabular = "tabular-nums [overflow-wrap:anywhere]";
const number = new Intl.NumberFormat("en-US");

function difference(delta: number) {
  if (!delta) return "No change";
  return money(Math.abs(delta)) + (delta > 0 ? " more" : " less");
}

function payoff(years: number) {
  return years ? years.toFixed(1) + " yrs" : "No payback";
}

export function PanelComparison({
  analysis, batteryCost, inverterCostAdderPerWatt, monthlyBill, onSelect, panelCount, selectedPanel,
}: PanelComparisonProps) {
  const [compareId, setCompareId] = useState("");
  const [prior, setPrior] = useState<{ id: string; count: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useMemo(() => buildPanelScenarios({
    analysis, batteryCost, inverterCostAdderPerWatt, monthlyBill, panelCount,
  }), [analysis, batteryCost, inverterCostAdderPerWatt, monthlyBill, panelCount]);
  const selected = rows.find(row => row.panel.id === selectedPanel.id);
  const alternatives = rows.filter(row => row.panel.id !== selectedPanel.id);
  const other = alternatives.find(row => row.panel.id === compareId) ?? alternatives[0];
  if (!selected || !other) return null;

  const current = selected.estimate;
  const next = other.estimate;
  const pair = [selected, other];

  function choose(id: string, count: number) {
    setCompareId(selectedPanel.id);
    setPrior({ id: selectedPanel.id, count: panelCount });
    onSelect?.(id, count);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  return (
    <article className="min-w-0" aria-labelledby="panel-comparison-title">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h3 id="panel-comparison-title" ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight text-ink">
          Compare panels for your roof
        </h3>
        <a href="#rooftop-analysis" className={link}>View this layout on the roof</a>
      </div>
      <div className="mt-3 min-w-0 overflow-hidden rounded-card border border-white/10 bg-black/15">
        <div className="grid min-w-0 gap-3 p-3 sm:grid-cols-2 sm:gap-5 sm:p-5">
          <div className="min-w-0">
            <span className="text-xs font-semibold text-sky-200">On your roof</span>
            <p className="flex min-h-11 items-center text-lg font-semibold text-ink">
              {getShortPanelName(selectedPanel)}
            </p>
            <p className="text-sm text-ink-muted [overflow-wrap:anywhere]">{selectedPanel.model}</p>
          </div>
          <label className="block min-w-0 text-xs font-semibold text-ink-muted">
            Compare with
            <select
              aria-label="Compare with"
              className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-white/20 bg-[#101c2b] px-2 text-base text-ink"
              value={other.panel.id}
              onChange={event => setCompareId(event.target.value)}
            >
              {alternatives.map(({ panel }) => (
                <option key={panel.id} value={panel.id}>{getShortPanelName(panel)}</option>
              ))}
            </select>
            <span className="mt-1 block text-sm font-normal [overflow-wrap:anywhere]">{other.panel.model}</span>
          </label>
        </div>

        <div className="border-y border-sky-300/20 bg-sky-300/[0.07] px-3 py-3 sm:px-5">
          <div role="status" className="text-sm leading-6 text-ink">
            {!next.panelCount ? (
              <p>No positions fit this module in the current roof model.</p>
            ) : !current.panelCount ? (
              <p>{next.panelCount} panels fit with {getShortPanelName(other.panel)}.</p>
            ) : (
              <>
                <p className="text-xs font-semibold text-sky-200">Switching to {getShortPanelName(other.panel)}</p>
                {next.panelCount !== panelCount && (
                  <p className="mt-1 font-semibold text-amber-100">Fewer fit: {next.panelCount} panels instead of {panelCount}.</p>
                )}
                <dl className="mt-1 grid gap-2 sm:grid-cols-3">
                  {[
                    ["Installed cost", next.installedCost - current.installedCost],
                    ["Savings per year", next.annualSavings - current.annualSavings],
                    ["20-year net savings", next.twentyYearCashCosts.totalSavings - current.twentyYearCashCosts.totalSavings],
                  ].map(([label, delta]) => (
                    <div key={label} className="flex flex-wrap justify-between gap-x-2 sm:block">
                      <dt className="text-xs leading-6 text-ink-muted">{label}</dt>
                      <dd className={"font-semibold sm:text-lg " + tabular}>{difference(Number(delta))}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </div>
          {onSelect && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
              <button
                type="button"
                disabled={!next.panelCount}
                className="min-h-11 w-full rounded-full bg-sky-200 px-5 text-sm font-semibold text-slate-950 disabled:opacity-50 sm:w-auto"
                onClick={() => choose(other.panel.id, next.panelCount)}
              >
                Select this panel
              </button>
              {prior && prior.id !== selectedPanel.id && (
                <button type="button" className={link} onClick={() => choose(prior.id, prior.count)}>
                  Restore previous layout
                </button>
              )}
            </div>
          )}
        </div>

        <table className={"w-full table-fixed text-right text-sm text-ink " + tabular}>
          <caption className="sr-only">Cash purchase comparison using your current bill and equipment</caption>
          <thead>
            <tr>
              <th scope="col" className="w-[38%] p-2 text-left text-xs font-medium text-ink-muted sm:px-5">Estimate</th>
              {pair.map(({ panel }) => (
                <th key={panel.id} scope="col" className="px-1.5 py-3 text-xs font-semibold sm:px-5 sm:text-sm">
                  {getShortPanelName(panel)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {comparisonMetrics.map(({ label, format }) => (
              <tr key={label} className="border-t border-white/[0.08]">
                <th scope="row" className="px-2 py-2 text-left text-xs font-medium text-ink-muted sm:px-5 sm:text-sm">{label}</th>
                {pair.map(({ panel, estimate }) => (
                  <td key={panel.id} className="px-1.5 py-2 text-xs font-semibold sm:px-5 sm:text-sm">
                    {estimate.panelCount ? format(estimate) : "No fit"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-3 py-3 text-xs leading-5 text-ink-muted sm:px-5">
          Both use the same <a className="text-sky-200 underline underline-offset-4" href={market.sourceUrl} target="_blank" rel="noreferrer">
            Arizona benchmark</a> of ${market.averagePerWatt.toFixed(2)}/W ({market.asOf}), plus your inverter adjustment
          {batteryCost ? " and " + money(batteryCost) + " battery" : ""}. These are estimates, not brand prices or installer quotes.
          Net savings subtract the cash cost. Negative means the system costs more than it saves.
        </p>
      </div>

      <details className="mt-3 rounded-card border border-white/10 bg-black/15 px-3 sm:px-5">
        <summary className="cursor-pointer py-3 text-sm font-semibold text-ink">Specifications and heat performance</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          {pair.map(({ panel }) => (
            <div key={panel.id} className="min-w-0 text-sm leading-6 text-ink-muted [overflow-wrap:anywhere]">
              <h4 className="font-semibold text-ink">{panel.brand} {panel.model}</h4>
              <p>{panel.type} · {panel.efficiency}% efficiency</p>
              <p>{panel.dimensions} · {panel.weight_kg} kg</p>
              <p>{panel.warranty_years}-year product warranty</p>
              <p>{panel.tempCoefficient}% per °C · about {exampleHotModuleWatts(panel)} W at 55°C</p>
              <a href={panel.specSourceUrl} target="_blank" rel="noreferrer" className={link}>
                {panel.brand} source
              </a>
            </div>
          ))}
        </div>
        <p className="pb-4 text-xs leading-5 text-ink-muted">
          Example: cells at 55°C versus the 25°C rating, with the same full sunlight.
          This <a className="text-sky-200 underline" href="https://pvpmc.sandia.gov/modeling-guide/2-dc-module-iv/point-value-models/pvwatts/" target="_blank" rel="noreferrer">
            temperature calculation</a> uses cell temperature, not outdoor air. It is not an annual loss or an extra reduction to your estimate.
          Confirm exact model availability and warranty terms with your installer.
        </p>
      </details>
      <PanelCatalog rows={rows} selectedId={selectedPanel.id} />
    </article>
  );
}

const comparisonMetrics: Array<{ label: string; format: (value: PanelScenario["estimate"]) => string }> = [
  { label: "Panels / max", format: e => e.panelCount + " / " + e.maxPanelCount },
  { label: "Size (kW)", format: e => e.systemKw.toFixed(1) },
  { label: "AC kWh/yr", format: e => number.format(e.annualKwh) },
  { label: "Installed", format: e => money(e.installedCost) },
  { label: "Savings/yr", format: e => money(e.annualSavings) },
  { label: "Payback", format: e => payoff(e.paybackYears) },
  { label: "20-year net", format: e => money(e.twentyYearCashCosts.totalSavings) },
];

function catalogValue(row: PanelScenario, key: PanelSortKey) {
  const value = panelValue(row, key);
  if (key === "brand") return value;
  if (!row.estimate.panelCount) return "No fit";
  if (key === "installedCost" || key === "net") return money(Number(value));
  if (key === "paybackYears") return payoff(row.estimate.paybackYears);
  if (key === "efficiency") return value + "%";
  if (key === "productWarranty") return value + " yrs";
  if (key === "heat") return value + " W";
  return number.format(Number(value));
}

function PanelCatalog({ rows, selectedId }: { rows: PanelScenario[]; selectedId: string }) {
  const [sort, setSort] = useState<{ key: PanelSortKey; descending: boolean }>({ key: "paybackYears", descending: false });
  const keys = Object.keys(PANEL_COLUMNS) as PanelSortKey[];

  return (
    <details className="mt-3 min-w-0 rounded-card border border-white/10 bg-black/15">
      <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-ink sm:px-5">Compare all panels</summary>
      <p className="px-3 pb-2 text-xs leading-5 text-ink-muted sm:px-5">
        Scroll across for all columns. Select a heading to sort. Use Compare with above to try a module.
      </p>
      <div className="overflow-x-auto rounded-b-[inherit]" tabIndex={0} role="region" aria-label="Scrollable panel catalog">
        <table className="w-full text-right text-sm tabular-nums text-ink">
          <caption className="sr-only">All modules for this layout</caption>
          <thead>
            <tr>
              {keys.map(key => {
                const active = sort.key === key;
                const Icon = active ? (sort.descending ? ArrowDown : ArrowUp) : ArrowUpDown;
                return (
                  <th key={key} scope="col" className={key === "brand" ? "text-left" : ""}
                    aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}>
                    <button
                      type="button"
                      className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap px-3 font-semibold text-sky-200"
                      onClick={() => setSort({ key, descending: active && !sort.descending })}
                    >
                      {PANEL_COLUMNS[key]} <Icon size={14} aria-hidden="true" />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortPanelScenarios(rows, sort.key, sort.descending).map(row => (
              <tr key={row.panel.id} className="border-t border-white/10">
                <th scope="row" className="min-w-44 px-3 py-2 text-left font-medium">
                  {catalogValue(row, "brand")}
                  {row.panel.id === selectedId && <span className="block text-xs text-sky-200">Selected</span>}
                </th>
                {keys.slice(1).map(key => (
                  <td key={key} className="whitespace-nowrap px-3 py-2">{catalogValue(row, key)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
