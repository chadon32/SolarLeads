# Measuring the installer handoff

The Savings and Financing shortcuts open the existing report form. Neither checks the contact box nor submits a request. Report-only and email follow-up do not require a phone number. For a callback, the homeowner supplies a number and chooses a time. A callback preference is not an appointment.

In Dashboard > Lead pipeline, filter Installer contact to Installer contact requested. Open the lead and use its chosen channel. Draft email opens the mail application; Call homeowner opens the dialer. Neither marks the lead contacted. Update the stage after the actual interaction. The preferred callback time also appears in the lead CSV. Unknown or report-only preferences do not get outreach shortcuts.

When a homeowner opts in, they may write a question or edit a starter about savings, the roof, or battery backup. Opting out clears the draft question. Open the lead's installer follow-up section for their stated timeline, ownership and question, when available. Start the conversation with that question rather than asking them to repeat it. Notes are not added to analytics or to the lead CSV. This uses existing lead columns; older records do not acquire inferred preferences.

After release, record the production date and compare equal windows with test leads excluded:

- Acquisition: where aggregate analytics is configured, count sessions that opened `installer_review_cta_opened`, broken down by `placement` (savings or financing). A click is interest, not consent.
- Requests: measure sessions that subsequently triggered `lead_submitted` with `contact_requested=true`. Report this share alongside raw counts; the dashboard's explicit installer requests are the operational record. Analytics blockers can cause the two sources to differ.
- Sales: follow those requested leads to contacted, quoted, and closed-won stages. Do not count a downloaded PDF, opened mail draft, dialer launch, or modeled system price as a sale. With few leads, review individual handoffs rather than claiming a conversion lift.
