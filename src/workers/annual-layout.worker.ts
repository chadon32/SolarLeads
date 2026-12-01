import { findAnnualLayout } from "@/lib/annual-usage-match";
import { getPanelFit, type SolarPanel } from "@/lib/solarPanels";
import type { RoofAnalysis } from "@/lib/roof-analysis";

export type AnnualLayoutJob = { analysis: RoofAnalysis; panel: SolarPanel; maximum: number; usageKwh: number };

self.onmessage = ({ data }: MessageEvent<AnnualLayoutJob>) => {
  const { analysis, panel, maximum, usageKwh } = data;
  if (!analysis.validSite || analysis.source !== "solar-api") {
    self.postMessage({ kind: "incomplete" });
    return;
  }
  self.postMessage(findAnnualLayout(usageKwh, maximum, count => {
    const fit = getPanelFit(panel, { roofData: analysis, selectedPanelCount: count });
    return fit.maxPanelsFit === count ? fit.annualKwh : NaN;
  }));
};
