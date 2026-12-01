export const MAX_PANEL_GROUPS = 8;
export type PanelGroup = { count: string; watts: string };
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
export const capacityLabel = (watts: number) => format.format(watts / 1000) + " kW DC";

function whole(raw: string) {
  const value = raw.trim();
  if (!/^(?:\d{1,4}|[1-9],\d{3})$/.test(value)) return null;
  const number = Number(value.replace(",", ""));
  return number > 0 ? number : null;
}

/** Work in integer DC watts, including the comparison at the precision printed on the quote. */
export function checkPanelSchedule(groups: readonly PanelGroup[], quotedKw: string) {
  const rows = groups.map(group => {
    const count = whole(group.count), watts = whole(group.watts);
    const used = Boolean(group.count.trim() || group.watts.trim());
    return { count, watts, invalidCount: used && count === null, invalidWatts: used && watts === null };
  });
  const valid = rows.filter(row => row.count !== null && row.watts !== null);
  const complete = groups.length <= MAX_PANEL_GROUPS && valid.length > 0 && !rows.some(r => r.invalidCount || r.invalidWatts);
  const totalWatts = valid.reduce((sum, r) => sum + r.count! * r.watts!, 0);
  const panels = valid.reduce((sum, r) => sum + r.count!, 0);
  const raw = quotedKw.trim();
  const match = /^(\d{1,6})(?:\.(\d{1,3}))?$/.exec(raw);
  const target = match ? Number(match[1]) * 1000 + Number((match[2] ?? "").padEnd(3, "0")) : 0;
  const invalidQuote = raw !== "" && target === 0;
  const step = 10 ** (3 - (match?.[2]?.length ?? 0));
  const difference = totalWatts - target;
  const comparison = !complete || !target ? null : !difference ? "The panel total matches the quoted DC size exactly."
    : Math.round(totalWatts / step) * step === target ? "The panel total matches when rounded to the precision on the quote."
    : "The panel total is " + capacityLabel(Math.abs(difference)) + (difference > 0 ? " above" : " below") + " the quoted size. Ask which panels are included.";
  const total = complete ? { panels, watts: totalWatts } : null;
  const summary = total ? panels + (panels === 1 ? " panel" : " panels") + " / " + capacityLabel(totalWatts) : null;
  const text = !summary || invalidQuote ? null : [
    "SolarTelligence | Panel schedule check", "",
    ...valid.map(r => r.count + " x " + r.watts + " W = " + capacityLabel(r.count! * r.watts!)),
    "Total: " + summary, ...(comparison ? ["Quoted system size: " + raw + " kW DC", comparison] : []), "",
    "This checks panel nameplate capacity only, not annual production, savings or roof fit.",
  ].join("\n");
  return { rows, total, summary, invalidQuote, comparison, text };
}
