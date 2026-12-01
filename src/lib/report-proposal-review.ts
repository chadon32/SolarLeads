export const proposalFields = [
  {
    key: "panelCount", label: "Panel count", suffix: "panels", example: "20", digits: 0,
    prompt: "Which roof sections are included, and where will panels be left out?",
  },
  {
    key: "systemSizeKw", label: "System size", suffix: "kW DC", example: "8.4", digits: 3,
    prompt: "What panel wattage and count make up the quoted DC capacity?",
  },
  {
    key: "annualKwh", label: "Annual production", suffix: "kWh/year", example: "15,000", digits: 0,
    prompt: "Which shade, orientation and system losses are included in the first-year production estimate?",
  },
] as const;

type Field = (typeof proposalFields)[number];
type FieldKey = Field["key"];
export type ReportBaseline = Record<FieldKey, number | null>;
export type ProposalDraft = Record<FieldKey, string>;
export const blankProposal: ProposalDraft = { panelCount: "", systemSizeKw: "", annualKwh: "" };

function readProposalValue(field: Field, raw: string) {
  const text = raw.trim();
  const pattern = field.key === "systemSizeKw" ? /^\d+(?:\.\d{1,3})?$/ : /^(?:\d+|\d{1,3}(?:,\d{3})+)$/;
  if (text.length > 20 || !pattern.test(text)) return null;
  const n = Number(text.replaceAll(",", ""));
  return n <= Number.MAX_SAFE_INTEGER / 1000 && (n > 0 || (n === 0 && field.key === "annualKwh")) ? n : null;
}

function display(field: Field, n: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: field.digits }).format(n) +
    " " + (field.key === "panelCount" && n === 1 ? "panel" : field.suffix);
}

/** Only three numeric measurements can enter the worksheet, never record identifiers or links. */
export function reviewProposal(baseline: ReportBaseline, draft: ProposalDraft) {
  const rows = proposalFields.map(field => {
    const raw = draft[field.key];
    const proposal = readProposalValue(field, raw);
    const invalid = raw.trim() !== "" && proposal === null;
    const saved = baseline[field.key];
    const recorded = saved !== null && Number.isFinite(saved) && saved >= 0;
    const precision = 10 ** field.digits;
    const delta = recorded && proposal !== null
      ? (Math.round(proposal * precision) - Math.round(saved * precision)) / precision : null;
    const difference = delta === null ? null : delta === 0 ? "Matches at the precision shown."
      : display(field, Math.abs(delta)) + (delta > 0 ? " above" : " below") + " the report.";
    return {
      field, invalid, hasProposal: proposal !== null, difference,
      saved: recorded ? display(field, saved) : "Not recorded",
      entered: proposal === null ? "Not supplied" : display(field, proposal),
      question: field.prompt,
    };
  });
  const validCount = rows.filter(r => r.hasProposal).length;
  const comparisonCount = rows.filter(r => r.difference !== null).length;
  const invalid = rows.some(r => r.invalid);
  const worksheet = invalid ? null : [
    "SolarTelligence | Installer proposal worksheet",
    "The saved report is a preliminary estimate. A difference is a question to discuss, not a verdict about a proposal.",
    "",
    ...rows.map(r => [r.field.label, "  Saved estimate: " + r.saved, "  Installer proposal: " + r.entered,
      ...(r.difference ? ["  " + r.difference] : []), "  Ask: " + r.question].join("\n")),
  ].join("\n\n");
  return { rows, validCount, comparisonCount, invalid, worksheet };
}
