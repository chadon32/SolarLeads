import { BILL_MONTHS, readBillCents } from "./bill-average";

export const HISTORY_SIZE_LIMIT = 16 * 1024;
export const BILL_CSV_TEMPLATE = ["Month,Amount", ...BILL_MONTHS.map(month => month + ",")].join("\r\n") + "\r\n";

type Entry = { month: number; amount: string };
type ParseResult = { entries: Entry[]; error: string | null };
const fail = (error: string): ParseResult => ({ entries: [], error });

function twoColumns(row: string): [string, string] | null {
  // Accept exactly two cells. A CSV amount containing thousands separators must be quoted.
  const separator = row.includes("\t") ? "\t" : ",";
  let quoted = false;
  let splitAt = -1;
  for (let i = 0; i < row.length; i++) {
    if (row[i] === '"') quoted = !quoted;
    if (!quoted && row[i] === separator) {
      if (splitAt !== -1) return null;
      splitAt = i;
    }
  }
  if (quoted || splitAt === -1) return null;
  const value = (text: string) => {
    const cell = text.trim();
    return cell.includes('"') ? /^"([^"]*)"$/.exec(cell)?.[1].trim() : cell;
  };
  const left = value(row.slice(0, splitAt)), right = value(row.slice(splitAt + 1));
  return left === undefined || right === undefined ? null : [left, right];
}

function parseMonth(cell: string) {
  const dated = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(cell);
  if (dated) {
    const month = Number(dated[2]) - 1;
    return { month, serial: Number(dated[1]) * 12 + month };
  }
  const name = cell.toLowerCase();
  const month = BILL_MONTHS.findIndex(m => m.toLowerCase() === name || m.slice(0, 3).toLowerCase() === name);
  return month === -1 ? null : { month, serial: null };
}

/** Parse only labeled monthly charges. Never return a partial import or echo arbitrary file contents in errors. */
export function parseBillHistory(raw: string): ParseResult {
  if (raw.length > HISTORY_SIZE_LIMIT) return fail("Use a smaller sheet with just the month and electricity charge columns (16 KB maximum).");
  const lines = raw.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const seen = new Set<number>();
  const serials: number[] = [];
  const entries: Entry[] = [];
  let first = true;
  let dated: boolean | undefined;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cells = twoColumns(lines[i]);
    const at = "Row " + (i + 1) + ": ";
    if (!cells) return fail(at + "use two columns separated by a comma or tab. In CSV, put amounts like \"1,245.50\" in quotes.");
    const [label, value] = cells;
    if (first && /^month$/i.test(label)) {
      if (!/^amount(?:\s*\(\$\))?$/i.test(value)) return fail(at + "use the header Month,Amount and dollar charges, not kWh or balances.");
      first = false;
      continue;
    }
    first = false;
    const parsed = parseMonth(label);
    if (!parsed) return fail(at + "use a month name (Jan or January) or YYYY-MM.");
    if (seen.has(parsed.month)) return fail(at + BILL_MONTHS[parsed.month] + " appears twice. Use one charge per month.");
    seen.add(parsed.month);
    const hasYear = parsed.serial !== null;
    if (dated !== undefined && hasYear !== dated) return fail(at + "use either month names throughout or YYYY-MM throughout.");
    dated = hasYear;
    if (parsed.serial !== null) {
      serials.push(parsed.serial);
      if (Math.max(...serials) - Math.min(...serials) >= 12) return fail(at + "use months from a single rolling 12-month period.");
    }
    if (!value) continue;
    const cents = readBillCents(value);
    if (cents === null) return fail(at + "use a nonnegative dollar amount with at most two decimal places, or leave the amount blank.");
    entries.push({ month: parsed.month, amount: Math.floor(cents / 100) + "." + String(cents % 100).padStart(2, "0") });
  }
  return entries.length ? { entries, error: null } : fail("Add at least one month and charge. Blank amounts do not count as zero.");
}

export function mergeBillHistory(current: readonly string[], entries: readonly Entry[]): string[] {
  const result = [...current];
  for (const { month, amount } of entries) result[month] = amount;
  return result;
}
