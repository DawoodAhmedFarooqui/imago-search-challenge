import { tokenize, dateSortKey } from "@imago/shared";
import type { PreprocessedMediaItem, SearchFilters, SortDir } from "@imago/shared";
import { bm25Term } from "./bm25";

/**
 * In-memory inverted index over preprocessed media items.
 *
 * Data model:
 *   postings: term -> { docId -> { suchtextTf, fotografenTf, bildnummerTf } }
 *   docLens : docId -> per-field token count
 *   docs    : docId -> stored item (so we can return full result without a second store)
 *
 * Why three TF channels instead of three separate indices: most queries hit `suchtext`
 * dominantly. Keeping channels co-located halves the hash lookups on read.
 *
 * Memory budget (rough, 10k items):
 *   ~50 tokens/doc * 10k = 500k postings entries; each ~50 bytes => ~25MB. Fine.
 *
 * Scaling beyond memory: shard by year bucket and run N indices behind a router.
 * See README for the millions-of-items story.
 */

const FIELD_WEIGHTS = {
  suchtext: 1.0,
  fotografen: 0.6,
  bildnummer: 0.4,
} as const;

interface PostingTf {
  s: number; // suchtext
  f: number; // fotografen
  b: number; // bildnummer
}

interface DocLengths {
  s: number;
  f: number;
  b: number;
}

export interface ScoredHit {
  doc: PreprocessedMediaItem;
  score: number;
}

export class InvertedIndex {
  private postings = new Map<string, Map<number, PostingTf>>();
  private docs = new Map<number, PreprocessedMediaItem>();
  private docLens = new Map<number, DocLengths>();

  // Sorted secondary index by datum for fast range filtering + sort.
  // Stored as a sorted array of (dateKey, docId). Rebuilt lazily.
  private dateOrder: { key: number; id: number }[] = [];
  private dateOrderDirty = true;

  // Facet helpers maintained incrementally.
  private creditCounts = new Map<string, number>();
  private restrictionCounts = new Map<string, number>();
  private yearCounts = new Map<number, number>();

  private sumLen: DocLengths = { s: 0, f: 0, b: 0 };

  add(doc: PreprocessedMediaItem): void {
    if (this.docs.has(doc.id)) {
      this.remove(doc.id); // upsert
    }

    const sTokens = doc.tokens; // primary, already preprocessed
    const fTokens = tokenize(doc.fotografen, { minLength: 2 });
    const bTokens = tokenize(doc.bildnummer, { minLength: 1 });

    const lens: DocLengths = { s: sTokens.length, f: fTokens.length, b: bTokens.length };
    this.docLens.set(doc.id, lens);
    this.sumLen.s += lens.s;
    this.sumLen.f += lens.f;
    this.sumLen.b += lens.b;

    this.addTokens(doc.id, sTokens, "s");
    this.addTokens(doc.id, fTokens, "f");
    this.addTokens(doc.id, bTokens, "b");

    this.docs.set(doc.id, doc);

    // facets
    bump(this.creditCounts, doc.fotografen, 1);
    for (const tag of doc.restrictionTags) bump(this.restrictionCounts, tag, 1);
    if (doc.year != null && doc.year !== 1900) bump(this.yearCounts, doc.year, 1);

    this.dateOrderDirty = true;
  }

  addMany(docs: PreprocessedMediaItem[]): void {
    for (const d of docs) this.add(d);
  }

  remove(id: number): void {
    const doc = this.docs.get(id);
    if (!doc) return;
    const lens = this.docLens.get(id)!;
    this.sumLen.s -= lens.s;
    this.sumLen.f -= lens.f;
    this.sumLen.b -= lens.b;
    this.docLens.delete(id);
    // Lazy: don't sweep postings — they'll be skipped at query time because docs.has check.
    // For long-running prod we'd compact periodically.
    this.docs.delete(id);
    bump(this.creditCounts, doc.fotografen, -1);
    for (const tag of doc.restrictionTags) bump(this.restrictionCounts, tag, -1);
    if (doc.year != null && doc.year !== 1900) bump(this.yearCounts, doc.year, -1);
    this.dateOrderDirty = true;
  }

  size(): number {
    return this.docs.size;
  }

  private addTokens(docId: number, tokens: string[], field: "s" | "f" | "b"): void {
    if (tokens.length === 0) return;
    const tfMap = new Map<string, number>();
    for (const t of tokens) tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
    for (const [term, tf] of tfMap) {
      let bucket = this.postings.get(term);
      if (!bucket) {
        bucket = new Map();
        this.postings.set(term, bucket);
      }
      let entry = bucket.get(docId);
      if (!entry) {
        entry = { s: 0, f: 0, b: 0 };
        bucket.set(docId, entry);
      }
      entry[field] += tf;
    }
  }

  /** Returns score=0 for filter-only queries; caller decides ordering. */
  search(
    queryTokens: string[],
    filters: SearchFilters,
    sort: { field: "datum" | "relevance"; dir: SortDir },
  ): ScoredHit[] {
    const N = this.docs.size;
    const avg: DocLengths = {
      s: N ? this.sumLen.s / N : 0,
      f: N ? this.sumLen.f / N : 0,
      b: N ? this.sumLen.b / N : 0,
    };

    // 1. Candidate set
    let candidates: Iterable<number>;
    const scoreOf = new Map<number, number>();

    if (queryTokens.length === 0) {
      candidates = this.docs.keys();
    } else {
      // Union of postings for all query terms (OR semantics). BM25 sums per term.
      const touched = new Set<number>();
      for (const term of queryTokens) {
        const bucket = this.postings.get(term);
        if (!bucket) continue;
        const df = countLiveDocs(bucket, this.docs);
        if (df === 0) continue;
        for (const [docId, tf] of bucket) {
          if (!this.docs.has(docId)) continue; // tombstoned
          const lens = this.docLens.get(docId)!;
          const sScore = bm25Term(tf.s, df, N, lens.s, avg.s) * FIELD_WEIGHTS.suchtext;
          const fScore = bm25Term(tf.f, df, N, lens.f, avg.f) * FIELD_WEIGHTS.fotografen;
          const bScore = bm25Term(tf.b, df, N, lens.b, avg.b) * FIELD_WEIGHTS.bildnummer;
          const inc = sScore + fScore + bScore;
          scoreOf.set(docId, (scoreOf.get(docId) ?? 0) + inc);
          touched.add(docId);
        }
      }
      candidates = touched;
    }

    // 2. Apply filters
    const filtered: ScoredHit[] = [];
    for (const id of candidates) {
      const doc = this.docs.get(id);
      if (!doc) continue;
      if (!passesFilters(doc, filters)) continue;
      filtered.push({ doc, score: scoreOf.get(id) ?? 0 });
    }

    // 3. Sort
    if (sort.field === "datum") {
      filtered.sort((a, b) => {
        const ka = dateSortKey(a.doc.datumIso);
        const kb = dateSortKey(b.doc.datumIso);
        return sort.dir === "asc" ? ka - kb : kb - ka;
      });
    } else {
      // relevance: primary score desc, then datum desc as tiebreak
      filtered.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return dateSortKey(b.doc.datumIso) - dateSortKey(a.doc.datumIso);
      });
    }

    return filtered;
  }

  facets(top = 20): {
    credits: { value: string; count: number }[];
    restrictions: { value: string; count: number }[];
    years: { value: number; count: number }[];
  } {
    return {
      credits: topN(this.creditCounts, top),
      restrictions: topN(this.restrictionCounts, top),
      years: topN(this.yearCounts, top).map((x) => ({ value: x.value, count: x.count })),
    };
  }
}

function passesFilters(doc: PreprocessedMediaItem, f: SearchFilters): boolean {
  if (f.credit) {
    // case-insensitive substring; matches DSL semantics ("teutopress" -> "IMAGO / teutopress")
    if (!doc.fotografen.toLowerCase().includes(f.credit.toLowerCase())) return false;
  }
  if (f.dateFrom) {
    if (!doc.datumIso || doc.datumIso < f.dateFrom) return false;
  }
  if (f.dateTo) {
    if (!doc.datumIso || doc.datumIso > f.dateTo) return false;
  }
  if (f.restrictions && f.restrictions.length > 0) {
    for (const req of f.restrictions) {
      if (!doc.restrictionTags.includes(req)) return false;
    }
  }
  return true;
}

function countLiveDocs(bucket: Map<number, PostingTf>, docs: Map<number, unknown>): number {
  // Bucket may include tombstoned docs; for accurate IDF, count only live entries.
  // For 10k items this is fast; for millions we'd maintain df incrementally.
  let n = 0;
  for (const id of bucket.keys()) if (docs.has(id)) n++;
  return n;
}

function bump<K>(m: Map<K, number>, key: K, delta: number): void {
  const v = (m.get(key) ?? 0) + delta;
  if (v <= 0) m.delete(key);
  else m.set(key, v);
}

function topN<K extends string | number>(m: Map<K, number>, n: number): { value: K; count: number }[] {
  const arr: { value: K; count: number }[] = [];
  for (const [value, count] of m) arr.push({ value, count });
  arr.sort((a, b) => b.count - a.count);
  return arr.slice(0, n);
}
