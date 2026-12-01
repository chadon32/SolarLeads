export const AC_OUTPUT_FACTOR = 0.85;
export const AC_OUTPUT_SOURCE = "https://developers.google.com/maps/documentation/solar/calculate-costs-us";

export function readAnnualUsage(raw: string) {
  const text = raw.trim();
  if (!text) return { kind: "empty" } as const;
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text)) return { kind: "invalid" } as const;
  const kwh = Number(text.replaceAll(",", ""));
  return kwh >= 1 && kwh <= 1_000_000 ? { kind: "valid", kwh } as const : { kind: "invalid" } as const;
}

export function annualEnergyMatch(dcKwh: number, usageKwh: number) {
  if (!Number.isFinite(dcKwh) || dcKwh <= 0 || !Number.isSafeInteger(usageKwh) || usageKwh < 1 || usageKwh > 1_000_000) return null;
  const modeledAc = dcKwh * AC_OUTPUT_FACTOR;
  const acKwh = Math.round(modeledAc);
  if (!Number.isSafeInteger(acKwh)) return null;
  return { acKwh, gapKwh: acKwh - usageKwh, percent: modeledAc / usageKwh * 100 };
}

export type AnnualLayoutResult =
  | { kind: "match"; count: number; acKwh: number; missing: number }
  | { kind: "shortfall" | "incomplete" };

export function findAnnualLayout(usageKwh: number, maximum: number, dcForCount: (count: number) => number): AnnualLayoutResult {
  if (!Number.isSafeInteger(maximum) || maximum < 1 || !Number.isSafeInteger(usageKwh) || usageKwh < 1 || usageKwh > 1_000_000) return { kind: "incomplete" };
  let missing = 0;
  // Adding a panel can select a different roof plane. Do not assume a monotonic production curve.
  for (let count = 1; count <= maximum; count++) {
    const dc = dcForCount(count);
    const match = annualEnergyMatch(dc, usageKwh);
    if (!match) { missing++; continue; }
    if (dc * AC_OUTPUT_FACTOR >= usageKwh) return { kind: "match", count, acKwh: match.acKwh, missing };
  }
  return { kind: missing ? "incomplete" : "shortfall" };
}

export function annualMatchLabel(percent: number) {
  if (percent > 0 && percent < 1) return "Under 1%";
  if (percent < 100 && Math.round(percent) === 100) return "Just under 100%";
  if (percent > 100 && Math.round(percent) === 100) return "Just over 100%";
  return Math.round(percent).toLocaleString("en-US") + "%";
}
