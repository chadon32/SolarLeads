import { HOME_OWNERSHIP_OPTIONS, SOLAR_TIMELINE_OPTIONS } from "./lead-form-values";

export type InstallerBrief = {
  ownership: string | null;
  timeline: string | null;
  question: string | null;
};

type LeadContext = {
  installer_contact_consent?: boolean | null;
  owns_home?: string | null;
  solar_timeline?: string | null;
  quote_notes?: string | null;
};

function option(value: string | null | undefined, choices: readonly string[]) {
  return choices.find(choice => choice.toLowerCase() === value?.trim().toLowerCase()) ?? null;
}

export function readInstallerBrief(lead: LeadContext): InstallerBrief | null {
  if (lead.installer_contact_consent !== true) return null;

  const raw = lead.quote_notes?.trim().replace(/\r\n/g, "\n") ?? "";
  // Web submissions include two generated header lines; older clients may send plain notes.
  const header = /^Home ownership: ([^\n]*)\nSolar timeline: ([^\n]*)(?:\nHomeowner notes: ([\s\S]*))?$/.exec(raw);
  const ownership = option(lead.owns_home, HOME_OWNERSHIP_OPTIONS) ?? option(header?.[1], HOME_OWNERSHIP_OPTIONS);
  const timeline = option(lead.solar_timeline, SOLAR_TIMELINE_OPTIONS) ?? option(header?.[2], SOLAR_TIMELINE_OPTIONS);
  const question = (header ? header[3] : raw)?.trim() || null;
  return ownership || timeline || question ? { ownership, timeline, question } : null;
}
