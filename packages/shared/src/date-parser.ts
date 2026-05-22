/**
 * Date parsing for IMAGO `datum` field.
 *
 * Input formats seen in the wild:
 *   "01.11.1995"   -> ISO 1995-11-01
 *   "01.01.1900"   -> sentinel for "unknown date" (treat year=1900 as null in UI)
 *   "1995"         -> ISO 1995-01-01 (year-only fallback)
 *   "1995-11-01"   -> already ISO, pass through
 *
 * Returns null on failure rather than throwing — search must not break on a bad row.
 */

const DDMMYYYY = /^(\d{2})\.(\d{2})\.(\d{4})$/;
const YYYY = /^(\d{4})$/;
const ISO = /^(\d{4})-(\d{2})-(\d{2})/;

export interface ParsedDate {
  iso: string;
  year: number;
  isSentinel: boolean;
}

export function parseDatum(input: string | undefined | null): ParsedDate | null {
  if (!input) return null;
  const s = input.trim();

  let m = DDMMYYYY.exec(s);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]);
    if (!isValidDate(year, month, day)) return null;
    const iso = `${year.toString().padStart(4, "0")}-${pad2(month)}-${pad2(day)}`;
    return { iso, year, isSentinel: year === 1900 && month === 1 && day === 1 };
  }

  m = YYYY.exec(s);
  if (m) {
    const year = Number(m[1]);
    return { iso: `${year}-01-01`, year, isSentinel: false };
  }

  m = ISO.exec(s);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (!isValidDate(year, month, day)) return null;
    return { iso: `${year}-${pad2(month)}-${pad2(day)}`, year, isSentinel: false };
  }

  return null;
}

function isValidDate(year: number, month: number, day: number): boolean {
  if (year < 1800 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  // Cheap month-length check; we don't need leap-year correctness for filtering.
  const monthLengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= monthLengths[month - 1]!;
}

function pad2(n: number): string {
  return n.toString().padStart(2, "0");
}

/** Comparable numeric key for sort. Null becomes 0 so unknown dates sort first ascending, last descending. */
export function dateSortKey(iso: string | null): number {
  if (!iso) return 0;
  return Date.parse(iso) || 0;
}
