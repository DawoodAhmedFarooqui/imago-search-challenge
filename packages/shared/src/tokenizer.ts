/**
 * Domain-aware tokenizer for IMAGO suchtext.
 *
 * Why custom: the upstream text mixes German + English, glues compound tokens
 * with `x` (e.g. `PUBLICATIONxINxGERxSUIxAUTxONLY`), and contains date-like
 * fragments (`11 95 her`) that confuse generic tokenizers.
 *
 * Steps:
 *   1. Strip IMAGO restriction blocks (handled by restriction-parser separately).
 *   2. Split `xIN`/`xONLY` style compounds before lowercasing.
 *   3. Lowercase + Unicode normalize (NFKD) so `ü` matches `u`.
 *   4. Split on non-alphanumerics, drop length-1 tokens and stop words.
 *   5. Keep numeric tokens (years, bildnummer-like digits) — useful for filtering.
 */

const STOP_WORDS_DE_EN = new Set([
  // English
  "the", "a", "an", "of", "in", "on", "at", "to", "and", "or", "for", "with", "by", "from", "is", "are", "was", "were", "be", "been",
  // German
  "der", "die", "das", "den", "dem", "des", "ein", "eine", "einer", "eines", "einem", "einen",
  "und", "oder", "aber", "in", "im", "an", "am", "auf", "mit", "von", "zu", "zum", "zur", "bei", "für",
  "ist", "sind", "war", "waren", "sein", "haben", "hat", "hatte",
  // IMAGO noise
  "publicationxinxgerxsuixautxonly", // catch the un-split form just in case
]);

const RESTRICTION_BLOCK_RE = /\bPUBLICATIONx[A-Zx]+xONLY\b/g;

/** Split tokens glued with the IMAGO `x` separator: `PUBLICATIONxINxGER` -> `PUBLICATION IN GER`. */
function splitXCompounds(input: string): string {
  // Only split when both sides are alphabetic, otherwise we'd murder dates and "10x" patterns.
  return input.replace(/([A-Za-z])x([A-Z])/g, "$1 $2");
}

export interface TokenizeOptions {
  /** Keep tokens like "publicationxin..." in output. Default false. */
  keepRestrictionTokens?: boolean;
  /** Minimum token length (after lowercasing). Default 2. */
  minLength?: number;
}

export function normalize(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

export function cleanText(input: string, opts: TokenizeOptions = {}): string {
  let s = input;
  if (!opts.keepRestrictionTokens) {
    s = s.replace(RESTRICTION_BLOCK_RE, " ");
  }
  s = splitXCompounds(s);
  return s;
}

export function tokenize(input: string, opts: TokenizeOptions = {}): string[] {
  const minLength = opts.minLength ?? 2;
  const cleaned = cleanText(input, opts);
  const normalized = normalize(cleaned);

  const out: string[] = [];
  // Split on anything that isn't a letter or digit; keep digit tokens.
  for (const raw of normalized.split(/[^a-z0-9]+/)) {
    if (!raw) continue;
    if (raw.length < minLength) continue;
    if (STOP_WORDS_DE_EN.has(raw)) continue;
    out.push(raw);
  }
  return out;
}

/** Build a snippet around the first matching term, with <mark> highlights. */
export function buildSnippet(text: string, queryTokens: string[], windowChars = 160): string {
  if (queryTokens.length === 0) {
    return text.slice(0, windowChars) + (text.length > windowChars ? "..." : "");
  }
  const lower = normalize(text);
  let firstHit = -1;
  let hitToken = "";
  for (const tok of queryTokens) {
    const idx = lower.indexOf(tok);
    if (idx >= 0 && (firstHit === -1 || idx < firstHit)) {
      firstHit = idx;
      hitToken = tok;
    }
  }
  if (firstHit === -1) {
    return text.slice(0, windowChars) + (text.length > windowChars ? "..." : "");
  }
  const start = Math.max(0, firstHit - Math.floor(windowChars / 3));
  const end = Math.min(text.length, start + windowChars);
  let snippet = text.slice(start, end);
  if (start > 0) snippet = "..." + snippet;
  if (end < text.length) snippet = snippet + "...";

  // Highlight every query token (case-insensitive) — simple, safe.
  const escaped = queryTokens
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (escaped.length === 0) return snippet;
  const re = new RegExp(`(${escaped.join("|")})`, "ig");
  return snippet.replace(re, "<mark>$1</mark>");
}
