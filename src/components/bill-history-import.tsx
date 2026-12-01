import { useId, useState } from "react";
import { BILL_CSV_TEMPLATE, HISTORY_SIZE_LIMIT, mergeBillHistory, parseBillHistory } from "@/lib/bill-history-import";

export default function BillHistoryImport({ months, onReview, onCancel }: {
  months: readonly string[];
  onReview: (values: string[], count: number) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [source, setSource] = useState("");
  const [fileError, setFileError] = useState("");
  const [reading, setReading] = useState(false);
  const result = parseBillHistory(source);
  const error = fileError || (source.trim() ? result.error : null);
  const count = result.entries.length;
  const overlaps = result.entries.filter(entry => months[entry.month]?.trim()).length;
  async function readFile(file: File) {
    setFileError("");
    setSource("");
    if (!/\.(csv|tsv|txt)$/i.test(file.name) || file.size > HISTORY_SIZE_LIMIT) {
      setFileError("Choose a CSV, TSV, or TXT file up to 16 KB. Do not select a full bill or a PDF.");
      return;
    }
    setReading(true);
    try {
      const contents = await file.text();
      if (!contents.trim()) setFileError("That file is empty. Choose another file or paste the two columns below.");
      else setSource(contents);
    } catch {
      setFileError("The file could not be read. Paste the month and charge columns instead.");
    } finally {
      setReading(false);
    }
  }
  return <div className="min-w-0 space-y-3">
    <p className="text-sm leading-6 text-ink-muted" id={id + "-help"}>
      Use one month and one electricity charge in dollars per row, from the same 12-month period. Copy two spreadsheet columns or use CSV.
      Include only charges, not kWh, account numbers or addresses. The file and individual amounts stay in this browser.
    </p>
    <a download="SolarTelligence-monthly-bills.csv" href={"data:text/csv;charset=utf-8," + encodeURIComponent(BILL_CSV_TEMPLATE)}
      className="inline-flex min-h-11 items-center text-sm font-semibold text-sky-200 underline underline-offset-4">
      Download blank CSV template
    </a>
    <label className="block text-sm font-semibold text-ink">Choose a local CSV or text file
      <input type="file" accept=".csv,.tsv,.txt" disabled={reading} aria-describedby={id + "-help"}
        className="mt-1 block min-h-11 w-full min-w-0 max-w-full text-sm text-ink-muted file:mr-2 file:rounded-lg file:border file:border-ridge file:bg-raised file:px-3 file:py-2 file:text-ink"
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readFile(file);
        }} />
    </label>
    <label className="block text-sm font-semibold text-ink" htmlFor={id}>Paste or edit monthly charges</label>
    <textarea id={id} rows={5} autoComplete="off" spellCheck={false} disabled={reading} value={source}
      placeholder={"Month,Amount\nJan,145.50\nFeb,132.00"} aria-invalid={Boolean(error)}
      aria-describedby={id + "-help " + id + "-status"}
      className="field-input min-h-24 w-full resize-y font-mono text-base"
      onChange={event => { setFileError(""); setSource(event.target.value); }} />
    <p className="text-xs leading-5 text-ink-muted">Use Jan, January, or YYYY-MM. Blank charges keep existing entries; 0 means a zero-dollar bill.</p>
    <p role="status" id={id + "-status"} aria-atomic="true" className={error ? "text-sm text-amber-100" : "text-sm text-ink"}>
      {reading ? "Reading the file on this device..." : error || (count ?
        count + (count === 1 ? " charge ready." : " charges ready.") + (overlaps ? " Months already entered that will be replaced: " + overlaps + "." : "") :
        "Paste rows or choose a file to start.")}
    </p>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!count || reading || Boolean(error)} className="btn btn-primary min-h-11"
        onClick={() => onReview(mergeBillHistory(months, result.entries), count)}>Review monthly amounts</button>
      <button type="button" className="btn btn-quiet min-h-11" onClick={onCancel}>Cancel import</button>
    </div>
    <p className="text-xs leading-5 text-ink-dim">Review updates the month fields only. Your estimate changes when you choose Use this average.</p>
  </div>;
}
