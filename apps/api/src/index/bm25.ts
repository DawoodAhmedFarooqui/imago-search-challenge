/**
 * BM25F — Okapi BM25 with field weighting.
 *
 * Why BM25 and not TF-IDF: BM25 normalizes for document length and saturates
 * raw term frequency, so a token appearing 50 times doesn't dominate. That's
 * exactly the failure mode you'd hit on a free-form caption field like `suchtext`,
 * where repeated names ("Michael Jackson Michael Jackson...") would otherwise win.
 *
 * Why field weights (BM25F-style): the `suchtext` content matters most, the
 * `fotografen` credit is secondary, and `bildnummer` only matters for exact ID
 * lookup. We approximate BM25F by computing a per-field BM25 contribution and
 * summing with weights — cleaner than re-deriving the full BM25F closed form,
 * and within rounding error for our purposes.
 *
 * Constants:
 *   k1 = 1.5 — standard for English; raising it helps with very repetitive text
 *   b  = 0.75 — standard length-normalization
 */

export const BM25_K1 = 1.5;
export const BM25_B = 0.75;

/** Per-field BM25 contribution for one (term, document) pair. */
export function bm25Term(
  tf: number,
  df: number,
  N: number,
  docLength: number,
  avgDocLength: number,
): number {
  if (tf === 0 || df === 0 || N === 0 || avgDocLength === 0) return 0;
  // Robertson/Sparck-Jones IDF with +1 smoothing to avoid negatives on common terms.
  const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
  const numer = tf * (BM25_K1 + 1);
  const denom = tf + BM25_K1 * (1 - BM25_B + BM25_B * (docLength / avgDocLength));
  return idf * (numer / denom);
}
