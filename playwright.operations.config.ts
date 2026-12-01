import { defineConfig } from "playwright/test";
import { qaAppPort } from "./scripts/dashboard-qa-ports.mjs";

// This suite mutates a disposable in-memory database. Never reuse a running server or accept a remote base URL.
const baseURL = "https://localhost:" + qaAppPort;
export default defineConfig({
  testDir: "./tests/operations",
  workers: 1,
  retries: 0,
  timeout: 60_000,
  outputDir: "qa-evidence/operations-results",
  use: { baseURL, ignoreHTTPSErrors: true, screenshot: "only-on-failure", trace: "retain-on-failure" },
  projects: [
    { name: "operations-desktop", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
    { name: "operations-mobile", testMatch: ["contact-preferences.spec.ts", "follow-up-queue.spec.ts", "submission-pace.spec.ts", "first-response.spec.ts", "reminder-agenda.spec.ts", "installer-worklists.spec.ts", "report-proposal-review.spec.ts", "report-id-search.spec.ts", "report-delivery-queue.spec.ts"], use: { browserName: "webkit", viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: "npm run preview:dashboard -- --qa-build",
    url: baseURL + "/dashboard",
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 45_000,
  },
});
