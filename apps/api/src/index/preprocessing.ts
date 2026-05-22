import { tokenize, extractRestrictions, tagsForRestriction, parseDatum } from "@imago/shared";
import type { RawMediaItem, PreprocessedMediaItem } from "@imago/shared";

let nextId = 1;

/**
 * Preprocess once at ingest time — runtime queries never re-parse.
 *
 * Steps:
 *   1. Extract restrictions from suchtext via the DFA, keep cleanedText.
 *   2. Parse datum into ISO + year.
 *   3. Tokenize cleanedText for the inverted index.
 *   4. Compute stable restrictionTags for filter/facet UI.
 */
export function preprocess(raw: RawMediaItem): PreprocessedMediaItem {
  const { restrictions, cleanedText } = extractRestrictions(raw.suchtext ?? "");
  const tags = restrictions.flatMap(tagsForRestriction);
  // de-dupe but keep stable order
  const restrictionTags = Array.from(new Set(tags));

  const parsedDate = parseDatum(raw.datum);
  const tokens = tokenize(cleanedText);

  return {
    id: nextId++,
    bildnummer: raw.bildnummer,
    fotografen: raw.fotografen,
    suchtext: raw.suchtext,
    datum: raw.datum,
    datumIso: parsedDate?.iso ?? null,
    year: parsedDate?.year ?? null,
    hoehe: Number(raw.hoehe) || 0,
    breite: Number(raw.breite) || 0,
    restrictions,
    restrictionTags,
    cleanText: cleanedText,
    tokens,
  };
}

/** For tests/reset. */
export function _resetIdForTests(): void {
  nextId = 1;
}
