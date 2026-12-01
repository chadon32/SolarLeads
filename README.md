# Solartelligence

Satellite-based roof analysis, solar readiness reports, and savings estimates for Arizona homeowners.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

The app uses the Next.js App Router and self-hosts its UI fonts through `next/font`.

## SEO maintenance

Public metadata uses the production origin in `src/lib/brand.ts`, not a preview
or dashboard URL. Use `publicPageMetadata` in `src/lib/seo.ts` for new public
pages, and add only canonical, indexable pages to `INDEXABLE_PATHS`. Private
estimate, report, dashboard, and confirmation routes must retain `noindex` and
their existing access checks. Robots rules are not authentication.

Homepage organization/site/service markup belongs only on the homepage. The
solar guide has a matching visible breadcrumb and `BreadcrumbList`. Do not add
invented reviews, local offices, installation prices, or credentials.

After building and starting a local production server on a free port, run:

```powershell
$env:PLAYWRIGHT_BASE_URL='http://localhost:3101'
npx playwright test tests/e2e/seo.spec.ts --project=chromium-desktop
$env:SEO_BASE_URL='http://localhost:3101'
$env:SEO_PHASE='current'
npm run seo:audit
```

The read-only audit saves raw metadata, screenshots, and three cold-browser lab
samples per route/device in `qa-evidence/seo-current`. It does not submit leads.
Set `SEO_INVENTORY_ONLY=1` to skip lab measurements. The September 2026 audit and
measurement/access requirements are in `docs/seo-audit-2026-09-22.md`.

## Environment Variables

Create a `.env.local` file with:

```bash
GOOGLE_PLACES_API_KEY=your_google_places_api_key_here
GOOGLE_MAPS_API_KEY=your_google_maps_api_key_here
GOOGLE_SOLAR_API_KEY=your_google_solar_api_key_here
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your_google_maps_browser_key_here
NEXT_PUBLIC_SITE_URL=https://your-domain.com
NEXT_PUBLIC_TURNSTILE_SITE_KEY=your_cloudflare_turnstile_site_key_here
# Optional Fourfold conversion delivery. Disabled unless both values are set.
# FOURFOLD_ATTRIBUTION_ENDPOINT=
# FOURFOLD_ATTRIBUTION_SECRET=
REPORT_SIGNING_SECRET=your_report_link_signing_secret_here
UTILITY_BILL_UPLOAD_SECRET=your_utility_bill_claim_secret_here
RATE_LIMIT_SECRET=your_rate_limit_secret_here
FOLLOW_UP_PROCESS_SECRET=your_follow_up_process_secret_here
CRON_SECRET=your_vercel_cron_secret_here
TURNSTILE_SECRET_KEY=your_cloudflare_turnstile_secret_key_here
SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key_here
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key_here
RESEND_API_KEY=your_resend_api_key_here
FROM_EMAIL=reports@solartelligence.com
RESEND_FROM_EMAIL=reports@solartelligence.com
ADMIN_EMAIL=owner@yourdomain.com
OWNER_EMAIL=owner@yourdomain.com
DASHBOARD_ACCESS_TOKEN=your_dashboard_token_here
ROOF_ANALYSIS_CACHE_TTL_DAYS=30
DISABLE_SOLAR_API_CALLS=false
DISABLE_PDF_GENERATION=false
DISABLE_EMAIL_SENDING=false
MAINTENANCE_MODE=false
```

For Vercel, add the same values in the project environment settings. Keep `GOOGLE_MAPS_API_KEY`, `GOOGLE_PLACES_API_KEY`, `GOOGLE_SOLAR_API_KEY`, the service role key, report signing secret, rate limit secret, follow-up process secret, dashboard access token, Turnstile secret, and Resend values server-side only. `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is the browser key used only for rendering the satellite map overlays. Do not create or deploy a `NEXT_PUBLIC_GOOGLE_SOLAR_API_KEY`; Solar API calls must stay behind server routes.

Lead notifications are sent server-side after Supabase confirms a new lead. Resend sends the homeowner report email and the optional admin lead email. If `RESEND_API_KEY` is missing in development, the app logs the email payload and still lets the homeowner reach the success screen. `FROM_EMAIL` and `ADMIN_EMAIL` are preferred; `RESEND_FROM_EMAIL` and `OWNER_EMAIL` remain supported for existing deployments. `FROM_EMAIL` should point to a verified Resend sender such as `reports@solartelligence.com`.

Fourfold attribution is an optional, best-effort server hook after a lead is saved. It is disabled unless `FOURFOLD_ATTRIBUTION_ENDPOINT` and `FOURFOLD_ATTRIBUTION_SECRET` are both configured. When enabled, it posts Fourfold's `eventId`/`occurredAt` payload to `/api/conversions`, with `attributionKey` only when the incoming `utm_id` matches Fourfold's deterministic `solarai-<platform>-<contentId>` format and the content ID is a Fourfold-generated UUID. Arbitrary or human-readable UTM values are discarded; the request never sends contact, address, utility, or report values, and redirects are rejected. A provider error is logged without failing the report request. No production endpoint or source bearer is configured in this repository, so attribution remains disabled until the owner supplies the Fourfold source and environment values.

To verify production notifications without creating a lead, mint a dashboard session with the token in a POST body, then call the protected test endpoint with the HttpOnly session cookie. For a non-browser check, send the token in an `Authorization` header:

```bash
curl -X POST "https://your-domain.com/api/notifications/test" \
  -H "Authorization: Bearer $DASHBOARD_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"channel":"email","testEmail":"you@example.com"}'
```

The response reports safe env status, whether email was attempted, the Resend message id, and sanitized provider errors. It never returns API keys. If email fails, check that `RESEND_API_KEY` is set in the Vercel Production environment, that `FROM_EMAIL`/`RESEND_FROM_EMAIL` is a verified Resend sender or verified domain, and that the deployment was redeployed after env changes. Inspect Vercel Function logs for `[notification-email:*]` and `[lead-notifications:*]` entries.

For per-lead notification diagnostics, run the latest `supabase/leads.sql` migration so the `leads` table has `email_sent_at`, `email_error`, and `notification_status`.

Production report links fail closed unless `REPORT_SIGNING_SECRET` is configured. The dashboard also fails closed in production unless `DASHBOARD_ACCESS_TOKEN` is configured, because it can expose homeowner lead data.

Report PDF URLs are signed with `exp` and `token` query parameters when `REPORT_SIGNING_SECRET` is present. In production, `/api/report/pdf` and `/report/[leadId]` reject unsigned, expired, invalid, or misconfigured public report links. Dashboard admins can still view/download reports after unlocking the protected dashboard with `DASHBOARD_ACCESS_TOKEN`.

Dashboard unlock forms submit the token by POST and create a signed, short-lived HttpOnly `azsa_dashboard_session` cookie. Day-to-day admin access uses that cookie; dashboard APIs also accept `Authorization: Bearer <DASHBOARD_ACCESS_TOKEN>` or `x-dashboard-token` for automation. Dashboard state-changing requests require a same-origin `Origin` or `Referer` when a browser session cookie is used. Dashboard tokens are never accepted in URL query parameters.

The rooftop analysis pipeline now uses Google Geocoding plus the Google Maps Platform Solar API by default. The analysis is live per address, so every selected rooftop pulls real Solar API values for panel count, roof area, pitch, and energy estimates.

## Abuse protection and API credit controls

Paid services are protected behind server routes and route-specific limits. Current defaults:

- `POST /api/leads`: 100 submissions per unique IP per hour, plus 5 per normalized email per day, 5 per normalized phone per day, and 8 per normalized address per day. Different IPs do not share the 100-request bucket.
- `POST /api/analyze-roof`: 8 requests per IP per 10 minutes, 30 per IP per day, and 12 per normalized address per day. Cache hits are served before the paid-path limits.
- `GET /api/report/pdf?raw=1`: 20 requests per IP per minute plus 3 PDF generations per lead per day after report auth/signature passes.
- `POST /api/utility-bills`: 6 upload attempts per IP per hour, plus 2 uploads per normalized email, phone, or address per day when the form provides that context.
- `POST /api/notifications/test`: dashboard auth required, then 5 test sends per hour.

The app also rejects oversized JSON/multipart requests, invalid file signatures, hidden honeypot submissions, and lead forms submitted too quickly to be realistic. Abuse events log route, pseudonymous IP/user-agent hashes, hashed address context where relevant, cache hit/miss, and whether a paid API was called. Logs never include API keys, dashboard tokens, raw contact details, or full submitted payloads.

Roof analysis cache entries are stored in `roof_analysis_cache` by normalized address plus rounded coordinates. The cache stores the normalized address, lat/lng, analysis payload, optional report/panel snapshots, `created_at`, `updated_at`, and `expires_at`. `ROOF_ANALYSIS_CACHE_TTL_DAYS` defaults to 30 days. The app checks the cache before calling the Google Solar API and returns cached valid or invalid analysis when available.

Cloudflare Turnstile is optional. Set both `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` to enable it on the lead form. If the secret is not configured, local development and production continue without Turnstile.

Emergency switches:

- `DISABLE_SOLAR_API_CALLS=true`: skips Google Solar API/data-layer calls and uses cache/fallback responses where possible.
- `DISABLE_PDF_GENERATION=true`: stops raw PDF generation.
- `DISABLE_EMAIL_SENDING=true`: skips Resend sends from all notification helpers.
- `MAINTENANCE_MODE=true`: returns a safe maintenance response from public submission and analysis routes.

For Google Cloud, restrict server keys to the needed APIs and deployment egress where possible. Restrict `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` by HTTP referrer to your production domains and localhost development origins. Consider Vercel WAF or Cloudflare firewall rules for country/rate filtering, known bot challenges, and blocking repeated 429 sources.

Run the SQL files in `supabase/` to create the `leads`, `lead_followups`, `request_events`, and `roof_analysis_cache` tables before testing the dashboard, rooftop analysis cache, or follow-up flow.

Utility bill uploads are stored in the private `utility-bills` bucket. The browser receives only a short-lived signed upload claim, never the raw Supabase object path. New uploads land under `pending/YYYY-MM-DD/` and are moved to `leads/{leadId}/utility-bill.ext` after a lead is saved. Keep the bucket private. Do not create public storage policies or expose storage object paths in emails, CSVs, dashboard markup, or homeowner pages. Set a dedicated high-entropy `UTILITY_BILL_UPLOAD_SECRET` (at least 32 characters in production); if it is missing or weak, only the utility-bill upload feature is disabled with a clear configuration response. A cleanup route is available at `POST /api/utility-bills/cleanup` to remove pending uploads older than 24 hours. Configure `CRON_SECRET` in Vercel Production and the route accepts Vercel Cron's `Authorization: Bearer <CRON_SECRET>` header; local development can use the dashboard token as a fallback.

During the upload-secret migration, existing claims signed with the previous configured fallback can be verified for their remaining one-hour lifetime by setting `UTILITY_BILL_UPLOAD_LEGACY_SECRET` to that previous secret in the deployment secret manager. The legacy value is verification-only and does not enable uploads by itself; set the dedicated secret before enabling uploads, keep both values only through the claim TTL, then remove the legacy value. New claims are never signed with the legacy value.

The follow-up processor route is ready for a scheduler call. If you use Vercel Cron or another job runner, send `FOLLOW_UP_PROCESS_SECRET` as a bearer token or `x-process-secret` header when calling `POST /api/follow-ups/process`.

### Lead and delivery safety

Public report submissions create new records; an email, phone number, property address, or roof-analysis proof is not permission to update an existing homeowner. A duplicate database constraint returns a recoverable 409 without exposing the existing report link or touching its utility bill. Existing report changes require verified support/admin handling; anonymous resubmission is not an edit mechanism.

Only `queued` and `scheduled` follow-ups can be sent. Both manual and scheduled delivery use the same atomic claim and sender. Interrupted processing, uncertain provider responses, and unconfirmed initial report delivery require review (`needs_review`), not an automatic resend. Legacy `failed` rows are also not retried blindly. Scheduling an existing sequence never resets its delivery states.

For a delivery requiring review, check the provider record and the saved delivery reference before taking further action. Do not reset it to `queued` merely to clear the warning. Resend deduplication expires after 24 hours; it is not a permanent exactly-once guarantee. No automatic reconciliation or new scheduling service is configured by this change.

The website, saved reports, PDF panel overlays, and 3D model now use the same cohesive panel cohort. Sparse provider configurations are interpolated only when per-panel energy is unavailable. Negative 20-year net benefits remain negative and are labeled as losses; catalog prices and tax assumptions are unchanged.

For a local smoke check that does not create a lead or call paid services, run
the dev server and then `npm run qa:browser`. Set `BASE_URL` to point the
browser check at another deployment. The check verifies the homepage copy,
unsigned PDF rejection, and unauthenticated dashboard mutation rejection.

## iPhone app

The `mobile/` project uses Expo and EAS Build, matching the TestFlight workflow
used by CarPartsRadar. It uses bundle ID `com.solartelligence.app` and is linked
to Expo project `@chadon32/solartelligence`. EAS compiles and signs the iOS app
on a cloud Mac, so production builds can be created and submitted from Windows.

The native client opens the shared production app at
`https://solartelligence.com`, preserving roof analysis, reports, Supabase data,
email delivery, uploads, and security controls. Server secrets remain in Vercel
and are never bundled in the iPhone app.

```bash
cd mobile
npm install
npm run typecheck
npm run export:ios
npm run testflight
```

The first EAS production build may prompt for Apple Developer credentials and
signing setup. EAS stores those credentials securely outside this repository.
Successful `testflight` builds are uploaded to App Store Connect for TestFlight;
promotion to App Review remains a manual action in App Store Connect.

Apple can reject a thin website wrapper under its minimum-functionality rules.
Before public submission, complete device QA for file uploads, PDF links,
external links, offline recovery, keyboard behavior, and rooftop map gestures,
then add genuinely native value if App Review requires it.

## Financial model assumptions

- The modeled Arizona retail electricity value is `$0.155/kWh`, rounded from the U.S. Energy Information Administration's April 2026 Arizona residential average of 15.48 cents/kWh.
- Savings are capped at the homeowner's entered annual electric bill. Utility fixed charges, demand charges, time-of-use periods, and export compensation are not fully modeled and require tariff/installer verification.
- **Savings > Find a matching layout:** enter annual household use in kWh to check the available counts for the selected roof and module. The browser checks each modeled layout in order against the unrounded first-year AC energy estimate. Missing production data is disclosed; there is no automatic layout change or installer contact. **Try this layout** updates the count, and **Restore previous layout** undoes that change. Annual energy coverage is not a zero-bill or backup-power guarantee.
- New estimates generated in 2026 model a `0%` federal residential clean-energy credit. Current IRS guidance says Section 25D is unavailable for expenditures after December 31, 2025. Historic 2022-2025 scenarios remain calculable at 30% when an installation year is supplied explicitly.
- The Arizona residential solar credit is shown separately as a potential nonrefundable credit of 25% of eligible cost, capped at $1,000. It is not automatically deducted from payback because individual eligibility and tax liability vary.
- Equipment cost, production, financing, and payback values are preliminary modeled estimates, not quotes or guarantees.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Before deploying, make sure the following are set in the Vercel **Production** environment, not only Preview or Development: `GOOGLE_PLACES_API_KEY`, `GOOGLE_MAPS_API_KEY`, `GOOGLE_SOLAR_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `REPORT_SIGNING_SECRET`, `DASHBOARD_ACCESS_TOKEN`, `RATE_LIMIT_SECRET`, `FOLLOW_UP_PROCESS_SECRET`, `UTILITY_BILL_UPLOAD_SECRET`, `RESEND_API_KEY`, and `FROM_EMAIL` or `RESEND_FROM_EMAIL`. Set `ADMIN_EMAIL` or `OWNER_EMAIL` when admin lead notifications are desired. Add Turnstile variables only when you are ready to enforce the challenge. Redeploy after changing Vercel environment variables.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
