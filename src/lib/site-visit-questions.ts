export const visitTopics = [
  ["roof", "Roof condition and usable space", "Which roof sections, obstructions, setbacks, or repairs would change my proposed layout?"],
  ["electrical", "Electrical service capacity and utility approval", "Does my electrical service need upgrades, and what steps does my utility require before connecting?"],
  ["production", "Sunlight and expected production", "What first-year production in kWh do you expect after shade and other losses? Which assumptions differ from this preliminary model?"],
  ["bill", "Bill savings and export credits", "Which utility plan, fixed charges, and export credits did you use to estimate my bill after solar?"],
  ["equipment", "Equipment, warranties, and final price", "Can I get the equipment models, warranties, and itemized cash price in writing, with storage and roof work shown separately?"],
] as const;

export type VisitTopicId = (typeof visitTopics)[number][0];
export const INSTALLER_NOTE_LIMIT = 3600;
export const questionsFor = (ids: readonly VisitTopicId[]) => visitTopics.filter(([id]) => ids.includes(id));
const normalized = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/** Insert only published question text. Never truncate a homeowner's own words or partially insert a batch. */
export function planQuestionInsert(note: string, ids: readonly VisitTopicId[]) {
  const existing = normalized(note);
  const missing = questionsFor(ids).filter(([, , question]) => !existing.includes(normalized(question)));
  const separator = note && !note.endsWith("\n") ? "\n" : "";
  const next = missing.length ? note + separator + missing.map(([, , q]) => q).join("\n") : note;
  const overBy = Math.max(0, next.length - INSTALLER_NOTE_LIMIT);
  return { note: overBy ? note : next, missing: missing.length, overBy };
}
