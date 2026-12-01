"use client";

import { useEffect, useState } from "react";
import { reminderCalendar, type reminderCalendarItems } from "@/lib/reminder-calendar";

type Items = ReturnType<typeof reminderCalendarItems>;

export function ReminderCalendarDownload({ items, label, filename }: { items: Items; label: string; filename: string }) {
  const [result, setResult] = useState<{ items: Items; url: string | null } | null>(null);
  useEffect(() => {
    if (!items.length) return;
    let active = true;
    let url: string | null = null;
    void reminderCalendar(items, new Date()).then(content => {
      if (!active) return;
      url = content ? URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" })) : null;
      setResult({ items, url });
    }).catch(() => { if (active) setResult({ items, url: null }); });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [items]);
  if (!items.length) return null;
  if (result?.items !== items) return <span className="text-sm text-ink-muted">Preparing calendar file...</span>;
  if (!result.url) return <span className="text-sm text-ink-muted">Calendar download is unavailable in this browser.</span>;
  return <a className="crm-button crm-button-secondary inline-flex min-h-11 items-center" href={result.url} download={filename}>{label}</a>;
}
