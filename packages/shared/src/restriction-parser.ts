import type { Restriction, RestrictionScope } from "./types";

/**
 * Restriction extractor — deterministic state machine, no LLM.
 *
 * Why a state machine over a regex bag: IMAGO restriction strings follow a small
 * grammar (`PUBLICATION` `(IN|EXCEPT)` `<COUNTRY>+` `ONLY`), but the country list is
 * open-ended and may grow. A DFA scales linearly with tokens and stays readable.
 * It also gives us a clean place to normalize 3-letter codes (SUI -> CH).
 *
 * Grammar handled:
 *   PUBLICATIONxINx<CC>(x<CC>)*xONLY        -> { scope: inclusion, countries: [...] }
 *   PUBLICATIONxEXCEPTx<CC>(x<CC>)*xONLY    -> { scope: exclusion, countries: [...] }
 *   <free-text> "no internet"               -> { scope: no_internet }
 *   <free-text> "editorial use only"        -> { scope: editorial_only }
 */

// IOC -> ISO 3166-1 alpha-2 (the codes IMAGO actually uses).
// Source: well-known IOC codes; extended as we see more in the corpus.
const IOC_TO_ISO2: Record<string, string> = {
  GER: "DE", SUI: "CH", AUT: "AT", FRA: "FR", ITA: "IT", ESP: "ES", POR: "PT",
  NED: "NL", BEL: "BE", DEN: "DK", SWE: "SE", NOR: "NO", FIN: "FI", IRL: "IE",
  GBR: "GB", USA: "US", CAN: "CA", MEX: "MX", BRA: "BR", ARG: "AR", JPN: "JP",
  CHN: "CN", KOR: "KR", AUS: "AU", NZL: "NZ", RSA: "ZA", RUS: "RU", POL: "PL",
  CZE: "CZ", SVK: "SK", HUN: "HU", GRE: "GR", TUR: "TR",
};

const RESTRICTION_BLOCK_RE = /PUBLICATIONx([A-Zx]+?)xONLY/g;
const NO_INTERNET_RE = /\bno\s+internet(\s+use)?\b/i;
const EDITORIAL_RE = /\beditorial\s+use\s+only\b/i;

type State = "INIT" | "AFTER_SCOPE" | "IN_COUNTRIES";

interface MachineResult {
  scope: RestrictionScope;
  countries: string[];
}

/** Run the DFA over the inner block (between `PUBLICATIONx` and `xONLY`). */
function runMachine(inner: string): MachineResult | null {
  const tokens = inner.split("x").filter(Boolean);
  let state: State = "INIT";
  let scope: RestrictionScope = "unknown";
  const countries: string[] = [];

  for (const tok of tokens) {
    switch (state) {
      case "INIT": {
        if (tok === "IN") {
          scope = "inclusion";
          state = "AFTER_SCOPE";
        } else if (tok === "EXCEPT" || tok === "NOT" || tok === "NOTIN") {
          scope = "exclusion";
          state = "AFTER_SCOPE";
        } else if (/^[A-Z]{3}$/.test(tok)) {
          // Some items omit IN/EXCEPT entirely: PUBLICATIONxGERxONLY
          scope = "inclusion";
          countries.push(IOC_TO_ISO2[tok] ?? tok);
          state = "IN_COUNTRIES";
        } else {
          return null;
        }
        break;
      }
      case "AFTER_SCOPE":
      case "IN_COUNTRIES": {
        if (/^[A-Z]{3}$/.test(tok)) {
          countries.push(IOC_TO_ISO2[tok] ?? tok);
          state = "IN_COUNTRIES";
        } else {
          // unexpected token mid-restriction, bail
          return null;
        }
        break;
      }
    }
  }
  if (state !== "IN_COUNTRIES" || countries.length === 0) return null;
  return { scope, countries };
}

export interface ExtractResult {
  restrictions: Restriction[];
  /** Text with restriction blocks stripped — useful for snippet rendering. */
  cleanedText: string;
}

export function extractRestrictions(text: string): ExtractResult {
  const out: Restriction[] = [];
  let cleaned = text;

  // 1. Structured PUBLICATIONx...xONLY blocks
  cleaned = cleaned.replace(RESTRICTION_BLOCK_RE, (match, inner: string) => {
    const result = runMachine(inner);
    if (result) {
      out.push({
        raw: match,
        scope: result.scope,
        countries: result.countries,
      });
    } else {
      out.push({ raw: match, scope: "unknown", countries: [] });
    }
    return " ";
  });

  // 2. Free-text patterns
  if (NO_INTERNET_RE.test(cleaned)) {
    out.push({ raw: "NO INTERNET", scope: "no_internet", countries: [] });
    cleaned = cleaned.replace(NO_INTERNET_RE, " ");
  }
  if (EDITORIAL_RE.test(cleaned)) {
    out.push({ raw: "EDITORIAL USE ONLY", scope: "editorial_only", countries: [] });
    cleaned = cleaned.replace(EDITORIAL_RE, " ");
  }

  return {
    restrictions: out,
    cleanedText: cleaned.replace(/\s+/g, " ").trim(),
  };
}

/**
 * Turn a Restriction into stable string tags used for the facet/filter UI.
 * Examples: "inclusion:DE", "exclusion:US", "no_internet", "editorial_only"
 * Also emits short country-only tags ("DE") so users can filter "show me anything restricted to DE".
 */
export function tagsForRestriction(r: Restriction): string[] {
  const tags: string[] = [];
  if (r.scope === "no_internet") tags.push("no_internet");
  else if (r.scope === "editorial_only") tags.push("editorial_only");
  else if (r.scope === "inclusion" || r.scope === "exclusion") {
    for (const c of r.countries) {
      tags.push(`${r.scope}:${c}`);
      tags.push(c);
    }
  }
  return tags;
}
