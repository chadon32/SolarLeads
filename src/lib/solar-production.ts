/** Google Solar provides DC yield; the household and utility see AC energy. */
export const AC_OUTPUT_FACTOR = 0.85;
export const AC_OUTPUT_SOURCE = "https://developers.google.com/maps/documentation/solar/calculate-costs-us";

export function estimateAnnualAcKwh(dcKwh: number) {
  if (!Number.isFinite(dcKwh) || dcKwh <= 0) return 0;
  const output = Math.round(dcKwh * AC_OUTPUT_FACTOR);
  return Number.isSafeInteger(output) ? output : 0;
}
