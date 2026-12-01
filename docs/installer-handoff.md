# Measuring the installer handoff

The homeowner receipt offers **Download PDF** and a separate report viewer. The same actions are available in the inline confirmation when session storage is unavailable. Both use the original signed access and expiry, whether or not email delivery succeeded. Opening a receipt does not generate a PDF. A download error leaves the receipt intact; downloading never sends another message or requests installer contact.

After a completed estimate, a homeowner can request just the PDF by adding their name and email. The analyzed address and electric bill range are prefilled and remain visible. Home ownership, purchase timeline and installer notes appear only when follow-up is requested. Turning follow-up off clears those answers. The API also discards them without explicit consent and only retains a callback number for phone follow-up.

The Savings and Financing shortcuts open the existing report form. Neither checks the contact box nor submits a request. Report-only and email follow-up do not require a phone number. For a callback, the homeowner supplies a number and chooses a time. A callback preference is not an appointment.

In Dashboard > Lead pipeline, filter Installer contact to Installer contact requested. Open the lead and use its chosen channel. Draft email opens the mail application; Call homeowner opens the dialer. Neither marks the lead contacted. Update the stage after the actual interaction. The preferred callback time also appears in the lead CSV. Unknown or report-only preferences do not get outreach shortcuts.

When a homeowner opts in, they may write a question or edit a starter about savings, the roof, or battery backup. Opting out clears the draft question. Open the lead's installer follow-up section for their stated timeline, ownership and question, when available. Start the conversation with that question rather than asking them to repeat it. Notes are not added to analytics or to the lead CSV. This uses existing lead columns; older records do not acquire inferred preferences.

Start in Dashboard > Overview > First-response inbox. It lists explicit installer requests marked New or Quote Requested within the selected submission period, oldest submission first. The current report form saves fresh opt-ins as Quote Requested. Review jumps to the selected pipeline record; it does not send a message or change the stage. If the inbox looks short, widen the submission period. This is a work list, not proof someone has or has not called.

On the homeowner's receipt, Invite a neighbor shares the public start page, never the private PDF. If the saved receipt has a supported referral code it is included; otherwise the invitation still works as a direct link. A report-only submission from a referred neighbor remains report-only. To evaluate this feature, use referral-linked submissions and their subsequent installer requests or won stages, not the number of times someone tapped Share.

After a conversation, open the lead's **Next follow-up reminder** and choose a date and time in Phoenix. The date is shared with the installer workspace via the existing `next_follow_up_at` column. Saving or clearing a reminder does not change the sales stage or delivery queue, contact the homeowner, reserve an appointment, or create a device notification. **Dashboard > Follow-ups > Follow-up reminders** shows due and upcoming dates for open opted-in leads across all loaded submissions. Opening an older reminder widens the pipeline period if needed. Refresh for current due labels. After a conflicting change, reload before editing again.

The installer drawer and lead pipeline share the same reminder editor. **In one hour** and **Next weekday at 9 AM** fill a draft in Phoenix time; only **Save reminder** writes it. Next weekday means the following Monday-Friday, not a holiday calendar. Logging contact in the installer drawer preserves a scheduled reminder and does not mark a queued email as delivered. Marking the follow-up closed or lost clears its reminder.

After release, record the production date and compare equal windows with test leads excluded:

- Acquisition: where aggregate analytics is configured, count sessions that opened `installer_review_cta_opened`, broken down by `placement` (savings or financing). A click is interest, not consent.
- Requests: measure sessions that subsequently triggered `lead_submitted` with `contact_requested=true`. Report this share alongside raw counts; the dashboard's explicit installer requests are the operational record. Analytics blockers can cause the two sources to differ.
- Sales: follow those requested leads to contacted, quoted, and closed-won stages. Do not count a downloaded PDF, opened mail draft, dialer launch, or modeled system price as a sale. With few leads, review individual handoffs rather than claiming a conversion lift.
