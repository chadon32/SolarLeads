import {
  getRoofAreaM2,
  getUsableAreaM2,
  type RoofAnalysis,
  type RoofGeoBounds,
  type SolarPanelConfigEstimate,
} from "@/lib/roof-analysis";
import { calculateFederalResidentialSolarCredit } from "@/lib/financial-model";
import {
  ARIZONA_AVG_ANNUAL_HOME_KWH,
  ARIZONA_AVG_RATE_PER_KWH,
  ARIZONA_FIXED_MONTHLY_CHARGE,
  INSTALLED_COST_PER_WATT,
  STANDARD_PANEL_WATTS,
} from "@/lib/solar-assumptions";

export {
  ARIZONA_AVG_ANNUAL_HOME_KWH,
  ARIZONA_AVG_RATE_PER_KWH,
  INSTALLED_COST_PER_WATT,
  STANDARD_PANEL_WATTS,
} from "@/lib/solar-assumptions";

import { getSelectedPanelEnergy } from "@/lib/selected-panel-energy";
import { AC_OUTPUT_FACTOR, estimateAnnualAcKwh } from "@/lib/solar-production";
import { estimateAnnualSolarSavings } from "@/lib/solar-savings";

const compassLabels = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
] as const;

const METERS_PER_DEGREE_LAT = 111_320;

/**
 * Planning allowances only. An installer must replace these with the
 * setbacks, pathways, obstructions, and module spacing required for the site.
 */
export const PRELIMINARY_ROOF_EDGE_RESERVE_METERS = 0.9144;
export const PRELIMINARY_PANEL_PACKING_FACTOR = 0.85;
export const PRACTICAL_PANEL_FLOOR = 8;

export type SharedSolarMetrics = {
  panelCount: number;
  maxPanelCount: number;
  originalCandidateCount: number;
  rejectedCandidateCount: number;
  systemKw: number;
  grossRoofAreaM2: number;
  usableRoofAreaM2: number;
  usablePctRoof: number;
  avgPitchDeg: number;
  annualKwh: number;
  monthlySavings: number;
  annualSavings: number;
  paybackYears: number;
  co2OffsetLbs: number;
  coveragePct: number;
  widthM: number;
  depthM: number;
  primaryOrientationLabel: string;
  annualSunlightHours: number;
};

/** Raw module candidates returned by the roof model before planning reserves. */
export function getProviderPanelCandidateCount(analysis: RoofAnalysis) {
  if (analysis.solarPanels.length > 0) {
    return analysis.solarPanels.length;
  }

  return Math.max(
    0,
    analysis.acceptedPanelCount ?? 0,
    analysis.panelCount
  );
}

/**
 * Conservative preliminary ceiling used by homeowner-facing controls.
 *
 * Each usable roof plane is evaluated independently so attached garages are
 * included without treating the entire building as one perfectly packable
 * rectangle. The result reserves three feet around every modeled plane, adds
 * a 15% layout allowance, and never exceeds the provider candidate count.
 */
export function getMaxPanelCount(analysis: RoofAnalysis) {
  const providerCandidateCount = getProviderPanelCandidateCount(analysis);

  if (providerCandidateCount <= 0) {
    return 0;
  }

  const panelAreaM2 = Math.max(
    analysis.panelWidthMeters * analysis.panelHeightMeters,
    0.1
  );
  const placementCounts = new Map<number, number>();

  for (const panel of analysis.solarPanels) {
    placementCounts.set(
      panel.segmentIndex,
      (placementCounts.get(panel.segmentIndex) ?? 0) + 1
    );
  }

  let preliminaryCapacity = 0;
  let segmentsWithCandidates = 0;

  analysis.roofSegments.forEach((segment, index) => {
    if (!segment.usable || segment.areaM2 <= 0) {
      return;
    }

    const segmentIndex = segment.segmentIndex ?? index;
    const placementCount = placementCounts.get(segmentIndex) ?? 0;
    const candidateCount =
      analysis.solarPanels.length > 0
        ? placementCount
        : Math.max(segment.panelsFit, 0);

    if (candidateCount <= 0) {
      return;
    }

    segmentsWithCandidates += 1;
    const insetRatio = getInsetAreaRatio(
      segment.bounds,
      PRELIMINARY_ROOF_EDGE_RESERVE_METERS
    );
    const areaLimitedCapacity = Math.max(
      0,
      Math.floor(
        (segment.areaM2 * insetRatio * PRELIMINARY_PANEL_PACKING_FACTOR) /
          panelAreaM2
      )
    );

    preliminaryCapacity += Math.min(candidateCount, areaLimitedCapacity);
  });

  if (segmentsWithCandidates > 0) {
    return Math.min(providerCandidateCount, preliminaryCapacity);
  }

  const wholeRoofInsetRatio = getDimensionInsetAreaRatio(
    analysis.widthM,
    analysis.depthM,
    PRELIMINARY_ROOF_EDGE_RESERVE_METERS
  );
  const areaLimitedCapacity = Math.max(
    0,
    Math.floor(
      (getUsableAreaM2(analysis) *
        wholeRoofInsetRatio *
        PRELIMINARY_PANEL_PACKING_FACTOR) /
        panelAreaM2
    )
  );

  return Math.min(providerCandidateCount, areaLimitedCapacity);
}

/**
 * Annual kWh a practical default should try to cover: bill-based usage when
 * known, otherwise a typical Arizona home.
 */
export function getTargetAnnualUsageKwh(monthlyBill?: number | null) {
  if (monthlyBill && monthlyBill > 0) {
    // The fixed monthly charge is not electricity use.
    return (Math.max(0, monthlyBill - ARIZONA_FIXED_MONTHLY_CHARGE) * 12) / ARIZONA_AVG_RATE_PER_KWH;
  }

  return ARIZONA_AVG_ANNUAL_HOME_KWH;
}

/**
 * Practical default system size: smallest layout that covers ~100% of the
 * target annual usage (bill or AZ average), capped at max roof capacity.
 * Raw provider packing is never used as the homeowner-facing upper bound.
 */
export function getRecommendedPanelCount(
  analysis: RoofAnalysis,
  options: { monthlyBill?: number | null; moduleWatts?: number } = {}
) {
  const providerWatts = analysis.panelCapacityWatts > 0 ? analysis.panelCapacityWatts : STANDARD_PANEL_WATTS;
  const moduleWatts = options.moduleWatts && options.moduleWatts > 0 ? options.moduleWatts : providerWatts;
  return getRecommendedPanelCountForTarget({
    maxPanelCount: getMaxPanelCount(analysis),
    solarPanelConfigs: analysis.solarPanelConfigs,
    solarPanels: analysis.solarPanels,
    targetAnnualKwh: getTargetAnnualUsageKwh(options.monthlyBill) * (providerWatts / moduleWatts),
    fallbackAnnualKwh:
      analysis.panelCount > 0
        ? analysis.annualKwh / Math.max(analysis.panelCount, 1)
        : 0,
  });
}

export function getRecommendedPanelCountForTarget(params: {
  maxPanelCount: number;
  solarPanelConfigs: SolarPanelConfigEstimate[];
  solarPanels: Array<{ yearlyEnergyDcKwh: number }>;
  targetAnnualKwh: number;
  fallbackAnnualKwh?: number;
}) {
  const maxPanelCount = Math.max(0, Math.floor(params.maxPanelCount));
  if (maxPanelCount <= 0) {
    return 0;
  }

  // Compare like units: household usage is AC, provider yields are DC.
  const targetDcKwh = Math.max(0, params.targetAnnualKwh) / AC_OUTPUT_FACTOR;

  let recommended = maxPanelCount;

  if (params.solarPanels.length >= maxPanelCount) {
    // Available positions are more granular than the provider's sparse presets.
    let energySum = 0;
    for (let index = 0; index < maxPanelCount; index += 1) {
      energySum += Math.max(params.solarPanels[index]?.yearlyEnergyDcKwh ?? 0, 0);
      if (energySum >= targetDcKwh) {
        recommended = index + 1;
        break;
      }
    }
  } else {
    const configs = params.solarPanelConfigs
      .filter((config) => config.panelsCount > 0 && config.yearlyEnergyDcKwh > 0)
      .sort((left, right) => left.panelsCount - right.panelsCount);
    const upper = configs.findIndex((config) => config.yearlyEnergyDcKwh >= targetDcKwh);
    if (upper >= 0) {
      const high = configs[upper];
      const low = configs[upper - 1] ?? { panelsCount: 0, yearlyEnergyDcKwh: 0 };
      const fraction = (targetDcKwh - low.yearlyEnergyDcKwh) / (high.yearlyEnergyDcKwh - low.yearlyEnergyDcKwh);
      recommended = Math.ceil(low.panelsCount + fraction * (high.panelsCount - low.panelsCount));
    } else {
      const last = configs.at(-1);
      const perPanel = last ? last.yearlyEnergyDcKwh / last.panelsCount : params.fallbackAnnualKwh;
      if (perPanel && perPanel > 0) recommended = Math.ceil(targetDcKwh / perPanel);
    }
  }

  // Keep a usable residential floor when the roof can support it, without
  // forcing max packing on large multi-face homes.
  const practicalFloor = Math.min(PRACTICAL_PANEL_FLOOR, maxPanelCount);
  recommended = Math.max(practicalFloor, Math.floor(recommended));

  return clamp(recommended, 1, maxPanelCount);
}

export function buildSolarMetrics(
  analysis: RoofAnalysis,
  options: {
    monthlyBill?: number | null;
    selectedPanelCount?: number | null;
    /** Already computed for the chosen module dimensions and physical layout. */
    selectedFit?: { annualKwh: number; maxPanelsFit: number; systemKw: number; netCost: number };
  } = {}
): SharedSolarMetrics {
  const maxPanelCount = getMaxPanelCount(analysis);
  const panelCount =
    maxPanelCount > 0 && options.selectedFit?.maxPanelsFit !== 0
      ? Math.floor(
          clamp(
            options.selectedPanelCount ?? getRecommendedPanelCount(analysis, { monthlyBill: options.monthlyBill }),
            1,
            maxPanelCount
          )
        )
      : 0;
  const grossRoofAreaM2 = getRoofAreaM2(analysis);
  const usableRoofAreaM2 = getUsableAreaM2(analysis);
  const avgPitchDeg = getAveragePitchDeg(analysis);
  const fit = options.selectedFit?.maxPanelsFit === panelCount ? options.selectedFit : null;
  const annualKwh = fit?.annualKwh ?? getAnnualKwhForPanelCount(analysis, panelCount);
  const annualBill =
    options.monthlyBill && options.monthlyBill > 0 ? options.monthlyBill * 12 : null;
  const annualSavings = estimateAnnualSolarSavings({ annualKwh, monthlyBill: options.monthlyBill });
  const systemKw = fit?.systemKw ?? roundTo((panelCount * STANDARD_PANEL_WATTS) / 1000, 1);
  const installedCost = panelCount * STANDARD_PANEL_WATTS * INSTALLED_COST_PER_WATT;
  const netInstalledCost = fit?.netCost ??
    (installedCost - calculateFederalResidentialSolarCredit(installedCost));
  const paybackYears =
    annualSavings > 0 ? roundTo(netInstalledCost / annualSavings, 1) : 0;
  const carbonFactorKgPerMwh =
    analysis.carbonOffsetFactorKgPerMwh && analysis.carbonOffsetFactorKgPerMwh > 0
      ? analysis.carbonOffsetFactorKgPerMwh
      : 390;
  const originalCandidateCount = Math.max(
    analysis.originalPanelCandidateCount ?? 0,
    getProviderPanelCandidateCount(analysis),
    maxPanelCount
  );
  const rejectedCandidateCount = Math.max(
    analysis.rejectedPanelCandidateCount ?? 0,
    originalCandidateCount - maxPanelCount,
    0
  );

  return {
    panelCount,
    maxPanelCount,
    originalCandidateCount,
    rejectedCandidateCount,
    systemKw,
    grossRoofAreaM2,
    usableRoofAreaM2,
    usablePctRoof: Math.round(
      grossRoofAreaM2 > 0 ? (usableRoofAreaM2 / grossRoofAreaM2) * 100 : 0
    ),
    avgPitchDeg,
    annualKwh,
    monthlySavings: Math.round(annualSavings / 12),
    annualSavings,
    paybackYears,
    co2OffsetLbs: Math.round((annualKwh / 1000) * carbonFactorKgPerMwh * 2.205),
    coveragePct: annualBill
      ? calculateEnergyOffsetPct(annualKwh, options.monthlyBill)
      : Math.min(100, Math.round((annualKwh / ARIZONA_AVG_ANNUAL_HOME_KWH) * 100)),
    widthM: roundTo(analysis.widthM, 1),
    depthM: roundTo(analysis.depthM, 1),
    primaryOrientationLabel: analysis.pitchDeg < 1 ? "Flat" : formatCompassDirection(analysis.primaryRoofAzimuth),
    annualSunlightHours: analysis.annualSunlightHours,
  };
}

export function calculateEnergyOffsetPct(
  annualKwh: number | null | undefined,
  monthlyBill: number | null | undefined,
  ratePerKwh = ARIZONA_AVG_RATE_PER_KWH
) {
  const kwh = Number(annualKwh);
  const bill = Number(monthlyBill);
  const rate = Number(ratePerKwh);

  if (!Number.isFinite(kwh) || kwh <= 0) {
    return 0;
  }

  if (!Number.isFinite(bill) || bill <= 0 || !Number.isFinite(rate) || rate <= 0) {
    return 0;
  }

  const energyBill = (bill - ARIZONA_FIXED_MONTHLY_CHARGE) * 12;
  if (energyBill <= 0) {
    return 0;
  }

  return Math.min(100, Math.max(0, Math.round(((kwh * rate) / energyBill) * 100)));
}

export function formatCompassDirection(value: number) {
  const index = Math.round((((value % 360) + 360) % 360) / 22.5) % compassLabels.length;
  return compassLabels[index];
}

export function findNearestPanelConfig(
  configs: SolarPanelConfigEstimate[],
  panelCount: number
) {
  if (!configs.length || panelCount <= 0) {
    return null;
  }

  return (
    configs.find((config) => config.panelsCount === panelCount) ??
    configs
      .filter((config) => config.panelsCount <= panelCount)
      .at(-1) ??
    configs.reduce((closest, config) =>
      Math.abs(config.panelsCount - panelCount) <
      Math.abs(closest.panelsCount - panelCount)
        ? config
        : closest
    )
  );
}

function getAnnualKwhForPanelCount(analysis: RoofAnalysis, panelCount: number) {
  return estimateAnnualAcKwh(getSelectedPanelEnergy(analysis, panelCount));
}

function getAveragePitchDeg(analysis: RoofAnalysis) {
  if (!analysis.roofSegments.length) {
    return roundTo(analysis.pitchDeg, 1);
  }

  return roundTo(
    analysis.roofSegments.reduce(
      (sum, segment) => sum + Math.max(segment.pitchDeg, 0),
      0
    ) / analysis.roofSegments.length,
    1
  );
}

function getInsetAreaRatio(
  bounds: RoofGeoBounds | null,
  edgeReserveMeters: number
) {
  if (!bounds) {
    return 1;
  }

  const centerLat = (bounds.northeast.lat + bounds.southwest.lat) / 2;
  const widthM =
    Math.abs(bounds.northeast.lng - bounds.southwest.lng) *
    METERS_PER_DEGREE_LAT *
    Math.max(Math.cos((centerLat * Math.PI) / 180), 0.01);
  const depthM =
    Math.abs(bounds.northeast.lat - bounds.southwest.lat) *
    METERS_PER_DEGREE_LAT;

  return getDimensionInsetAreaRatio(widthM, depthM, edgeReserveMeters);
}

function getDimensionInsetAreaRatio(
  widthM: number,
  depthM: number,
  edgeReserveMeters: number
) {
  if (widthM <= 0 || depthM <= 0) {
    return 1;
  }

  const insetWidthM = Math.max(0, widthM - edgeReserveMeters * 2);
  const insetDepthM = Math.max(0, depthM - edgeReserveMeters * 2);

  return clamp((insetWidthM * insetDepthM) / (widthM * depthM), 0, 1);
}

function roundTo(value: number, precision: number) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
