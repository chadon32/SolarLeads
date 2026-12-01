# Measuring the installer handoff

**Compare an installer proposal** on a valid receipt opens the worksheet in the saved report. Enter any available panel count, DC capacity, and first-year production to compare with the recorded estimate, or download the blank worksheet before the conversation. The text file contains design measurements and questions only. Entries clear on refresh; no consent, lead, PDF, email, or installer notification is created. Missing stored measurements stay unknown. A difference is not a quality rating. The preview reads saved summary fields rather than fetching or regenerating the full roof model.

The homeowner receipt offers **Download PDF** and a separate report viewer. The same actions are available in the inline confirmation when session storage is unavailable. Both use the original signed access and expiry, whether or not email delivery succeeded. Opening a receipt does not generate a PDF. A download error leaves the receipt intact; downloading never sends another message or requests installer contact.

After a completed estimate, a homeowner can request just the PDF by adding their name and email. The analyzed address and electric bill range are prefilled and remain visible. Home ownership, purchase timeline and installer notes appear only when follow-up is requested. Turning follow-up off clears those answers. The API also discards them without explicit consent and only retains a callback number for phone follow-up.

The Savings and Financing shortcuts open the existing report form. Neither checks the contact box nor submits a request. Report-only and email follow-up do not require a phone number. For a callback, the homeowner supplies a number and chooses a time. A callback preference is not an appointment.

In Dashboard > Lead pipeline, filter Installer contact to Installer contact requested. Open the lead and use its chosen channel. Draft email opens the mail application; Call homeowner opens the dialer. Neither marks the lead contacted. Update the stage after the actual interaction. The preferred callback time also appears in the lead CSV. Unknown or report-only preferences do not get outreach shortcuts.

When a homeowner opts in, they may write a question or edit a starter about savings, the roof, or battery backup. Opting out clears the draft question. Open the lead's installer follow-up section for their stated timeline, ownership and question, when available. Start the conversation with that question rather than asking them to repeat it. Notes are not added to analytics or to the lead CSV. This uses existing lead columns; older records do not acquire inferred preferences.

Start in Dashboard > Overview > First-response inbox. It lists explicit installer requests marked New or Quote Requested within the selected submission period, oldest submission first. The current report form saves fresh opt-ins as Quote Requested. Review jumps to the selected pipeline record; it does not send a message or change the stage. If the inbox looks short, widen the submission period. This is a work list, not proof someone has or has not called.

On the homeowner's receipt, Invite a neighbor shares the public start page, never the private PDF. If the saved receipt has a supported referral code it is included; otherwise the invitation still works as a direct link. A report-only submission from a referred neighbor remains report-only. To evaluate this feature, use referral-linked submissions and their subsequent installer requests or won stages, not the number of times someone tapped Share.

After a conversation, open the lead's **Next follow-up reminder** and choose a date and time in Phoenix. The date is shared with the installer workspace via the existing `next_follow_up_at` column. Saving or clearing a reminder does not change the sales stage or delivery queue, contact the homeowner, reserve an appointment, or create a device notification. **Dashboard > Follow-ups > Follow-up reminders** shows due and upcoming dates for open opted-in leads across all loaded submissions. Opening an older reminder widens the pipeline period if needed. Refresh for current due labels. After a conflicting change, reload before editing again.

The installer drawer and lead pipeline share the same reminder editor. **In one hour** and **Next weekday at 9 AM** fill a draft in Phoenix time; only **Save reminder** writes it. Next weekday means the following Monday-Friday, not a holiday calendar. Logging contact in the installer drawer preserves a scheduled reminder and does not mark a queued email as delivered. Marking the follow-up closed or lost clears its reminder.

**Installer dashboard > Installer worklist** opens on confirmed installer requests. Report-only, needs-review and test records have separate lists without sales shortcuts. Test status wins over any stored preference. Missing preference or an unrecognized stage is never treated as permission. Pipeline totals cover the latest 250 submissions, not the entire database. Closed requests remain counted but have no outreach shortcut. PDFs accessed counts records flagged when a PDF was served (inline or as a download), not visits to the report summary or proof a homeowner read it. CSV exports follow the active list and filters, omit notes, and leave email and phone blank outside the installer-request list.

In the installer workspace, choose **Open requests with homeowner notes** to see open, opted-in requests that include an actual homeowner message, oldest submissions first. Ownership and timeline alone do not qualify. Open **View lead** to read the homeowner's original words alongside their preferred contact method. Opening a record does not mark a message read, log contact, or schedule outreach. The displayed order also applies to filtered CSV exports; the note text itself is not exported. On phones, the table shows name, stage, and actions; the drawer holds the remaining details.

Two focus buttons help plan a shift in **Installer dashboard > Installer requests**:

- **Reminders due by tonight** includes overdue reminders and the rest of today's Phoenix reminders, earliest first. On a phone, the due time appears under the homeowner's name.
- **No reminder set** shows open requests with a confirmed empty reminder, oldest submission first. Missing or unreadable reminder data is excluded and counted separately. Open **View lead** to set a reminder.

Only one focus button applies at a time. Search and other filters narrow that list, and CSV exports only the resulting rows. Clock labels update while this tab is open; refresh to load another teammate's edits. Neither view sends outreach.

After release, record the production date and compare equal windows with test leads excluded:

- Acquisition: where aggregate analytics is configured, count sessions that opened `installer_review_cta_opened`, broken down by `placement` (savings or financing). A click is interest, not consent.
- Requests: measure sessions that subsequently triggered `lead_submitted` with `contact_requested=true`. Report this share alongside raw counts; the dashboard's explicit installer requests are the operational record. Analytics blockers can cause the two sources to differ.
- Sales: follow those requested leads to contacted, quoted, and closed-won stages. Do not count a downloaded PDF, opened mail draft, dialer launch, or modeled system price as a sale. With few leads, review individual handoffs rather than claiming a conversion lift.
