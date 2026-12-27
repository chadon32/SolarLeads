import { selectCohesiveSolarPanels } from "@/lib/panel-layout";
import type { RoofAnalysis } from "@/lib/roof-analysis";

const compass = ["North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"];

export type OutputGroup = {
  label: string;
  panels: number;
  annualKwh: number;
  percent: number;
};

/**
 * Attribute the already modeled AC total to the same locations used in 3D.
 * Position DC yields are weights, not a second production or losses model.
 */
export function getRoofOutput(
  analysis: RoofAnalysis,
  panelCount: number,
  annualKwh: number,
  dimensions = { widthMeters: analysis.panelWidthMeters, heightMeters: analysis.panelHeightMeters },
): OutputGroup[] {
  if (analysis.source !== "solar-api" || !Number.isSafeInteger(panelCount) || panelCount <= 0 ||
      panelCount > analysis.solarPanels.length || !Number.isFinite(annualKwh) || annualKwh < 1) return [];
  const positions = selectCohesiveSolarPanels({
    panels: analysis.solarPanels, targetCount: panelCount,
    panelWidthMeters: dimensions.widthMeters, panelHeightMeters: dimensions.heightMeters,
  });
  if (positions.length !== panelCount) return [];

  const byDirection = new Map<string, { label: string; panels: number; weight: number }>();
  for (const panel of positions) {
    const { pitchDeg, azimuthDeg, yearlyEnergyDcKwh: weight } = panel;
    if (panel.directionUnknown || !Number.isFinite(weight) || weight <= 0 ||
        !Number.isFinite(pitchDeg) || pitchDeg < 0 || pitchDeg > 90 ||
        !Number.isFinite(azimuthDeg) || azimuthDeg < 0 || azimuthDeg > 360) return [];
    // On flat faces the provider may report 0 as the azimuth. That is not north.
    const label = pitchDeg < 1 ? "Flat" : compass[Math.round(azimuthDeg / 45) % compass.length];
    const group = byDirection.get(label) ?? { label, panels: 0, weight: 0 };
    group.panels++;
    group.weight += weight;
    byDirection.set(label, group);
  }
  const groups = Array.from(byDirection.values()).sort((a, b) => b.weight - a.weight);
  const total = groups.reduce((sum, group) => sum + group.weight, 0);
  if (!Number.isFinite(total)) return [];

  const allocate = (units: number) => {
    // Give leftover units to the largest fractions, breaking ties in chart order.
    const exact = groups.map(group => group.weight / total * units);
    const rounded = exact.map(Math.floor);
    const remainder = units - rounded.reduce((sum, n) => sum + n, 0);
    exact.map((value, i) => ({ i, fraction: value - rounded[i] }))
      .sort((a, b) => b.fraction - a.fraction)
      .slice(0, remainder)
      .forEach(({ i }) => { rounded[i]++; });
    return rounded;
  };
  const kwh = allocate(Math.round(annualKwh));
  const percent = allocate(100);
  return groups.map(({ label, panels }, i) => {
    return { label, panels, annualKwh: kwh[i], percent: percent[i] };
  });
}
