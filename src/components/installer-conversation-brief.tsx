import type { InstallerBrief } from "@/lib/installer-brief";

export function InstallerConversationBrief({ brief }: { brief: InstallerBrief | null }) {
  if (!brief) return null;
  const context = [
    brief.timeline && "Solar timeline: " + brief.timeline,
    brief.ownership === "Own" ? "Owns the home" : brief.ownership === "Rent" ? "Rents the home" : null,
  ].filter(Boolean).join(" / ");

  return <div className="my-3 min-w-0 space-y-2 border-l-2 border-sky-200/40 pl-3" role="group" aria-label="Conversation brief">
    {context && <p className="text-sm text-ink-muted">{context}</p>}
    {brief.question && <>
      <p className="text-sm font-semibold text-ink">In their own words</p>
      <blockquote className="whitespace-pre-wrap text-sm leading-6 text-ink [overflow-wrap:anywhere]">{brief.question}</blockquote>
    </>}
  </div>;
}
