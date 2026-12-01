"use client";

import { useRef, useState } from "react";
import { publicEstimateInvite } from "@/lib/public-estimate-invite";

export function EstimateInvite({ origin, referralCode }: { origin: string; referralCode?: string | null }) {
  const url = publicEstimateInvite(origin, referralCode);
  const intro = "Check your own roof's solar potential with Solartelligence.";
  const message = encodeURIComponent(intro + " " + url);
  const [notice, setNotice] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const buttonClass = "btn btn-secondary min-h-11 px-4 py-2.5";

  function manualCopy() {
    setNotice("Select and copy the invitation link below.");
    field.current?.focus();
    field.current?.select();
  }
  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) return manualCopy();
      await navigator.clipboard.writeText(url);
      setNotice("Invitation link copied.");
    } catch { manualCopy(); }
  }
  async function share() {
    try {
      setNotice("");
      await navigator.share({ title: "Check your roof", text: intro, url });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) manualCopy();
    }
  }
  return (
    <section aria-labelledby="invite-heading" className="mt-5 rounded-card border border-amber-300/14 bg-amber-300/[0.055] p-5">
      <p className="text-xs font-semibold text-amber-100">Invite a neighbor</p>
      <h2 id="invite-heading" className="mt-2 text-2xl font-semibold text-ink">Let them check their own roof</h2>
      <p className="mt-2 text-sm leading-6 text-slate-300">This opens a fresh estimate. It does not share your address, bill, or private PDF.</p>
      <label className="mt-4 block text-sm text-slate-300" htmlFor="estimate-invite-link">Invitation link</label>
      <input className="mt-1 min-h-11 w-full rounded-card border border-white/15 bg-night px-3 text-sm text-ink"
        id="estimate-invite-link" ref={field} readOnly value={url} onFocus={event => event.currentTarget.select()} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={buttonClass} onClick={copy}>Copy invitation</button>
        {typeof navigator.share === "function" && <button type="button" className={buttonClass} onClick={share}>Share invitation</button>}
        <a href={`sms:?body=${message}`} className={buttonClass}>Text message</a>
        <a href={`https://wa.me/?text=${message}`} target="_blank" rel="noreferrer" className={buttonClass}>WhatsApp</a>
      </div>
      <p role="status" className="mt-2 text-sm text-sky-100">{notice}</p>
    </section>
  );
}
