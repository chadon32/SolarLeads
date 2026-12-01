"use client";

import { Download, FileText } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getReceiptReportLinks } from "@/lib/receipt-report-links";
import { ReportDeliveryHelp } from "@/components/report-delivery-help";
import { reportReference } from "@/lib/report-reference";
import { normalizeReportEmailDeliveryStatus } from "@/lib/report-email-status";

export function ReceiptReportActions({ reportUrl, receiptId, email, delivery }: {
  reportUrl?: string; receiptId?: string | null; email?: string; delivery?: string;
}) {
  const links = getReceiptReportLinks(reportUrl);
  const expiresAt = links?.expiresAt;
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function savePdf() {
    if (!links || pending.current || now >= links.expiresAt) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setNotice("Preparing your PDF...");
    const timeout = window.setTimeout(() => controller.abort(), 60_000);
    try {
      const response = await fetch(links.download, { signal: controller.signal, cache: "no-store", referrerPolicy: "no-referrer", redirect: "error" });
      if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "application/pdf") {
        setNotice(response.status === 429
          ? "The download limit has been reached. Try again later; there is no need to submit your report again."
          : "The PDF could not be downloaded. Try again or choose Open PDF report.");
        return;
      }
      const file = await response.blob();
      if (!file.size) throw new Error("Empty PDF");
      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "SolarTelligence-report.pdf";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setNotice("Download started. Check your browser's downloads for SolarTelligence-report.pdf.");
    } catch {
      setNotice("The download did not finish. Check your connection, then retry or choose Open PDF report.");
    } finally {
      window.clearTimeout(timeout);
      pending.current = null;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!expiresAt || now >= expiresAt) return;
    const refresh = () => setNow(Date.now());
    const timer = window.setTimeout(refresh, Math.min(2_147_483_647, Math.max(1, expiresAt - Date.now())));
    window.addEventListener("pageshow", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [expiresAt, now]);

  const help = <ReportDeliveryHelp reference={links?.reference ?? reportReference(receiptId)} email={email} status={normalizeReportEmailDeliveryStatus(delivery)} />;
  if (!links || now >= links.expiresAt) {
    return <><p role="status" className="mt-4 rounded-card border border-ridge px-4 py-3 text-sm leading-6 text-ink-muted">
      {links ? "This private report link has expired." : "This receipt has no usable private report link."}
      {" "}If you saved the PDF, you can still use that copy. Ask for help below, or <Link href="/" className="underline">start a fresh estimate</Link>.
    </p>{help}</>;
  }
  const expiry = new Date(links.expiresAt);
  return <><section aria-label="Your private report" className="mt-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <button type="button" disabled={busy} onClick={savePdf} className="btn btn-primary min-h-12 gap-2 px-5 py-3 disabled:opacity-60">
        <Download aria-hidden="true" className="h-4 w-4" /> {busy ? "Preparing PDF..." : "Download PDF"}
      </button>
      <a href={links.viewer} target="_blank" rel="noreferrer" className="btn btn-secondary min-h-12 gap-2 px-5 py-3">
        <FileText aria-hidden="true" className="h-4 w-4" /> Open PDF report
      </a>
    </div>
    <p role="status" aria-atomic="true" className="text-sm leading-6 text-ink-muted not-empty:mt-2">{notice}</p>
    <a href={links.viewer + "#proposal-worksheet"} target="_blank" rel="noreferrer"
      className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-sky-100 underline underline-offset-4">
      Compare an installer proposal with this report
    </a>
    <p className="mt-2 text-sm leading-6 text-ink-muted">
      Save a copy before your private link expires on{" "}
      <time dateTime={expiry.toISOString()}>{expiry.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time> (your local time).
    </p>
  </section>{help}</>;
}
