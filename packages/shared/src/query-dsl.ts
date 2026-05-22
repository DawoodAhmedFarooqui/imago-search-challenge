import type { SearchFilters } from "./types";

/**
 * Tiny query DSL that lets power users mix structured filters with free text.
 *
 * Examples:
 *   michael jackson                              -> { freeText: "michael jackson", filters: {} }
 *   credit:teutopress michael                    -> { freeText: "michael", filters: { credit: "teutopress" } }
 *   credit:"IMAGO / teutopress" from:1995-01-01  -> credit + dateFrom
 *   restrictions:DE,US editorial                 -> filters.restrictions=[DE,US], freeText="editorial"
 *   from:1990 to:1999 jackson                    -> date range + free text
 *
 * Field grammar:
 *   <key>:<value>                  bare token   (e.g. credit:teutopress)
 *   <key>:"value with spaces"      quoted       (e.g. credit:"IMAGO / teutopress")
 *   <key>:v1,v2,v3                 list         (only for restrictions)
 *
 * Why: writing a hand parser is ~80 lines, gives us a UX that scales from "type
 * a name" to "complex structured query", and removes any guessing about what the
 * UI's filter dropdowns should look like — they are first-class query syntax.
 */

const FIELD_RE = /(credit|from|to|restrictions):(?:"([^"]+)"|([^\s]+))/gi;

export interface ParsedQuery {
  freeText: string;
  filters: SearchFilters;
}

export function parseQuery(input: string): ParsedQuery {
  if (!input) return { freeText: "", filters: {} };

  const filters: SearchFilters = {};
  let freeText = input;

  freeText = freeText.replace(FIELD_RE, (_match, keyRaw: string, quoted: string | undefined, bare: string | undefined) => {
    const key = keyRaw.toLowerCase();
    const value = (quoted ?? bare ?? "").trim();
    if (!value) return " ";

    switch (key) {
      case "credit":
        filters.credit = value;
        break;
      case "from":
        filters.dateFrom = normalizeDateInput(value);
        break;
      case "to":
        filters.dateTo = normalizeDateInput(value);
        break;
      case "restrictions":
        filters.restrictions = value.split(",").map((v) => v.trim()).filter(Boolean);
        break;
    }
    return " ";
  });

  return {
    freeText: freeText.replace(/\s+/g, " ").trim(),
    filters,
  };
}

/** Accept `1995`, `1995-01`, `1995-01-15`; normalize to ISO date. */
function normalizeDateInput(v: string): string {
  if (/^\d{4}$/.test(v)) return `${v}-01-01`;
  if (/^\d{4}-\d{2}$/.test(v)) return `${v}-01`;
  return v;
}

/** Merge DSL-parsed filters with explicit query-string filters; explicit wins. */
export function mergeFilters(fromDsl: SearchFilters, explicit: SearchFilters): SearchFilters {
  return {
    credit: explicit.credit ?? fromDsl.credit,
    dateFrom: explicit.dateFrom ?? fromDsl.dateFrom,
    dateTo: explicit.dateTo ?? fromDsl.dateTo,
    restrictions: explicit.restrictions?.length ? explicit.restrictions : fromDsl.restrictions,
  };
}
