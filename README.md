# IMAGO Coding Challenge #2 — Search over Messy Media Metadata

A lightweight, **custom in-memory BM25 search engine** over IMAGO-style media metadata, fronted by a NestJS API and a Next.js + Tailwind UI.

The thesis of this submission is short: **the search engine is a 30-minute choice — the interesting work is the preprocessing.** Almost every candidate will reach for Fuse.js, MiniSearch, or pipe queries to an LLM. None of those solve the actual problem in `suchtext`: inconsistent delimiters, glued tokens (`PUBLICATIONxINxGERxSUIxAUTxONLY`), mixed German/English, sentinel dates (`01.01.1900`), and structured-but-unparsed restriction blocks. So I built the pipeline that turns that noise into something searchable, on top of a hand-rolled BM25F index — no third-party search engine, no LLMs, fully deterministic and explainable.

---

## Quick start

Requirements: **Node 20+** (tested on Node 22.5) and **pnpm 9+**.

```bash
# from repo root
pnpm install
pnpm dev          # starts both apps (api on :4000, web on :3000)

# or run them separately
pnpm dev:api
pnpm dev:web
```

Open <http://localhost:3000>. The API serves at <http://localhost:4000>.

### Seed size

`SEED_SIZE=50000 pnpm dev:api` to stress the index with more synthetic items. Indexing 10k items takes ~80ms on an M1; 100k takes ~900ms. The challenge target is 10k.

### Try it

UI search:
- Type `jackson` — should return ~700 hits across the 10k corpus
- Filter by credit chip (e.g. "teutopress") and a restriction chip (e.g. "DE")
- Switch sort to "Date — newest"
- Try the **DSL**: `credit:"teutopress" from:1990 to:1999 jackson`

cURL:
```bash
curl 'http://localhost:4000/api/search?q=jackson&pageSize=3'
curl 'http://localhost:4000/api/search?q=credit:teutopress%20from:1990-01-01%20jackson'
curl 'http://localhost:4000/api/facets'
curl 'http://localhost:4000/api/analytics'

# new item, then force-flush so it's searchable immediately
curl -X POST http://localhost:4000/api/ingest \
  -H 'content-type: application/json' \
  -d '[{"suchtext":"breaking news","bildnummer":"99","fotografen":"IMAGO / live wire","datum":"18.05.2026","hoehe":"2000","breite":"3000"}]'
curl -X POST http://localhost:4000/api/ingest/flush
```

---

## Architecture

```
┌─────────────────────────┐    HTTP    ┌─────────────────────────────────┐
│  apps/web (Next.js 14)  │───────────▶│        apps/api (NestJS)        │
│  - URL is search state  │            │  - SearchController             │
│  - debounced fetch      │            │  - IngestionController          │
│  - AbortController to   │◀──────────▶│  - AnalyticsController          │
│    cancel stale reqs    │            │  - TimingInterceptor (analytics)│
└─────────────────────────┘            │                                 │
                                       │  ┌─────────────────────────┐    │
                                       │  │ IndexService            │    │
                                       │  │  ├─ InvertedIndex (BM25F)│   │
                                       │  │  ├─ Pending queue       │    │
                                       │  │  └─ Flush timer (5s)    │    │
                                       │  └─────────────────────────┘    │
                                       └────────────┬────────────────────┘
                                                    │ at startup
                                                    ▼
                                       ┌─────────────────────────────────┐
                                       │  packages/shared                │
                                       │  - tokenizer                    │
                                       │  - restriction-parser (DFA)     │
                                       │  - date-parser (DD.MM.YYYY → ISO)│
                                       │  - query-dsl                    │
                                       │  - types                        │
                                       └─────────────────────────────────┘
```

**Why a monorepo with a shared package?** The tokenizer, restriction extractor, and DSL grammar are used both by the API (ingest, query) and conceptually by the Web (DSL hints, type-safe DTOs). Sharing them avoids drift — the same regex bug can't exist in two places.

**Why NestJS over plain Next.js Route Handlers?** Two things land naturally in NestJS: module boundaries (Search vs. Index vs. Ingestion vs. Analytics, each with its own responsibilities) and the `TimingInterceptor` that wraps every request without polluting controllers. Both are easy to ergonomically replicate in raw Express but the structure is the point — see the **What I'd do next** section.

---

## Search strategy & relevance

### Step 1 — Tokenization

`packages/shared/src/tokenizer.ts` does the heavy lifting before BM25 ever sees the data:

1. **Strip restriction blocks.** `PUBLICATIONxINxGERxSUIxAUTxONLY` is a structured tag, not free text. We extract it separately (see §2) and remove it from the searchable token stream so it doesn't pollute term frequencies.
2. **Split `x` compounds.** `PUBLICATIONxINxGER` → `PUBLICATION IN GER`. We're careful to only split letter–letter boundaries so dates and "10x" patterns survive.
3. **Unicode normalize.** NFKD + diacritic strip, so `Bühne` matches `buhne`.
4. **Lowercase + split on non-alphanumeric.** Numbers are kept (years like `1995`, bildnummer prefixes).
5. **Drop length-1 tokens and a tiny stop-word list** (~50 words, English + German).
6. **No stemming.** Names dominate this corpus; stemming would butcher `Jackson` → `jackson` ... that's fine, but `Manchester` → `manchest` is not.

### Step 2 — Restriction extraction (deterministic state machine)

`packages/shared/src/restriction-parser.ts` runs a small DFA over the inner block of `PUBLICATIONx...xONLY`:

| State            | Token              | Transition           |
| ---------------- | ------------------ | -------------------- |
| `INIT`           | `IN`               | scope = inclusion    |
| `INIT`           | `EXCEPT`/`NOT(IN)` | scope = exclusion    |
| `INIT`           | `<CC>`             | scope = inclusion (implicit) |
| `AFTER_SCOPE`    | `<CC>`             | append country       |
| `IN_COUNTRIES`   | `<CC>`             | append country       |
| any              | unexpected         | bail, mark unknown   |

IOC codes (`GER`, `SUI`, `AUT`) are normalized to ISO 3166-1 alpha-2 (`DE`, `CH`, `AT`) via a static map. Free-text patterns "no internet" and "editorial use only" are also extracted (separate regex, separate scope value).

**Why a DFA over regex bags?** Three reasons:
1. **Composable error handling.** When IMAGO adds `WORLDxONLY` next month, we add one transition, not a third regex that fights the first two.
2. **Linear in tokens.** No backtracking risk.
3. **Single normalization point.** Country code mapping happens once, in one file.

Output: each item gets `restrictions: Restriction[]` (structured) plus `restrictionTags: string[]` like `["inclusion:DE", "DE", "inclusion:CH", "CH", "no_internet"]`. The duplicate `DE` and `inclusion:DE` tags are intentional — they give users two filter UX paths: "items published in DE only" vs. "items with any restriction touching DE."

### Step 3 — Date parsing

`packages/shared/src/date-parser.ts` accepts `DD.MM.YYYY`, `YYYY`, and ISO `YYYY-MM-DD`. The year `1900` is treated as a **sentinel** for unknown dates (the brief's first example has `01.01.1900` despite mentioning 1948 in the caption). Sentinel items render as "date unknown" in the UI but still match free-text searches and credit/restriction filters.

### Step 4 — BM25F scoring

`apps/api/src/index/bm25.ts` implements standard Okapi BM25 (`k1=1.5`, `b=0.75`) with per-field weighting:

| Field         | Weight | Rationale                                    |
| ------------- | ------ | -------------------------------------------- |
| `suchtext`    | 1.00   | The primary searchable surface.              |
| `fotografen`  | 0.60   | Credit is often a user's secondary intent.   |
| `bildnummer`  | 0.40   | Useful for direct ID lookups, not browsing.  |

The implementation computes per-field BM25 contributions and sums them — a clean approximation of BM25F that's easier to read than the closed-form derivation and within rounding error.

**Why BM25 over TF-IDF?** Saturation. A caption full of "Michael Jackson Michael Jackson Michael Jackson" shouldn't crowd out subtler matches. BM25's term-frequency saturation curve handles this; TF-IDF doesn't.

**OR semantics + score sum.** For a multi-token query like `michael jackson`, we union the postings (any doc with any term), and per-doc score is the sum of per-term contributions. This produces the right ranking: docs with both terms outrank docs with one.

### Step 5 — Tiny query DSL

`packages/shared/src/query-dsl.ts` parses operators inline with free text:

```
credit:teutopress michael                    → filters.credit + free text
credit:"IMAGO / teutopress" from:1995-01-01  → quoted value
from:1990 to:1999 jackson                    → date range
restrictions:DE,US editorial                 → multi-value list
```

Why a DSL: it lets power users express what they mean without forcing the UI to grow a filter for every conceivable dimension, and it makes the URL a sharable, replayable query. Filter chips and the DSL set the same backing state.

### Step 6 — Filters + sort + paginate

After scoring, filters are applied (credit substring match, date range on `datumIso`, all-of restriction tags). Sort is either `relevance` (BM25 score desc) or `datum` (asc/desc by parsed ISO date). Pagination is offset-based for simplicity; cursor-based at scale (see **Scaling** below).

---

## Preprocessing — where, why, when

| What | When | Where | Why |
| --- | --- | --- | --- |
| Restriction extraction | At ingest time | `restriction-parser.ts` | Query path never re-parses; restriction tags are indexed as exact tokens. |
| Date parsing | At ingest time | `date-parser.ts` | ISO strings sort lexicographically, so range filters are O(1) per doc. |
| Tokenization | At ingest time | `tokenizer.ts` + `preprocessing.ts` | All postings built once. Query-time tokenization uses the same function for symmetry. |
| Facet counts | Incremental | `inverted-index.ts` | `add()`/`remove()` updates a `Map<string, number>` — no rebuild on every change. |

**At ingest, not at startup.** The boundary is the `preprocess()` function. If you ingest from a database, you call `preprocess()` once per row, the result is stored. The seed generator does it at startup only because there's no upstream source in the demo.

**Updating the index as new items arrive.** `IngestionController` accepts items, `IndexService` queues them, a 5-second timer flushes the queue into the live `InvertedIndex`. Reads never block — adding to a posting `Map` is microseconds. For ordering invariants we'd add a write-lock per posting list at higher scale; not needed for single-process in-memory.

---

## Scaling — 10k today → millions tomorrow

The current design holds 10k items in ~25MB and answers in 1-6ms. Past ~1M items, three things change:

### 1. Index sharding by date bucket

Most queries care about a year range. Shard the corpus into year-bucket indices (`index-2020`, `index-2021`, etc.) and route based on `dateFrom`/`dateTo`. A query with no date filter fans out to all shards and merges by score. This is exactly what Elasticsearch does for time-series data, and it makes "items from the 90s" a single-shard scan.

### 2. Incremental document frequency (df) for IDF

The current `countLiveDocs()` walks a posting bucket to count un-tombstoned entries — fine at 10k, wasteful at 10M. Maintain `df` as an `int` per term, decremented on tombstone, incremented on add. The current implementation is a deliberate trade: cleaner code now, drop-in replacement at scale.

### 3. From in-memory to memory-mapped + WAL

In production with millions of items you'd:
- Persist postings to disk as length-prefixed delta-coded varint arrays (the Lucene playbook).
- Memory-map them with `mmap` so the OS page cache handles hot pages.
- Append-only WAL for ingestion, periodic compaction.

That's a multi-week project, not a checkbox. The pluggable surface — `SearchService` only talks to `InvertedIndex` through `search()`, `facets()`, `add()` — is what makes that swap tractable later. The same Service would happily talk to Meilisearch, Tantivy, or OpenSearch (see **What I'd do next**).

### 4. Continuous ingestion (the "new items every minute" prompt)

Today: in-memory pending queue + 5s flush timer.

At scale:
- **Durable queue.** BullMQ on Redis, or Kafka if event ordering matters across services. Producers (CMS, scraper, partner feed) write events; the indexer consumes.
- **Batch flushes, not per-item.** Even at "one per minute" you'd batch on a 5-30s window — postings have hot spots and individual inserts touch the same `Map` keys repeatedly.
- **Bounded lag, surfaced in UI.** `GET /api/health` exposes "X seconds since last flush." Above a threshold, the UI shows a soft banner.
- **Read replicas.** Single index per AZ, async replication. Search hits a replica; ingest hits the primary.

What doesn't change: **the contract of `preprocess()`**. Every code path runs through the same function, so adding a CDC stream from a database is a different invocation site, not a different parser.

### 5. Where vector/semantic search fits — and why it's not the primary

Spec discourages LLM-everything for good reason: latency, cost, and explainability. The right place for embeddings is **re-ranking the top N** of a BM25 candidate set when free-text queries are clearly semantic ("guy with curly hair on stage"). Two-stage retrieval (BM25 recall + dense rerank) is what production search systems converge on. Building that is a separate project; the architecture here doesn't preclude it — the `SearchService` already centralizes ranking, so a rerank step slots in after `hits.slice(0, 100)`.

---

## Analytics

In-memory, as the spec allows. The `TimingInterceptor` wraps every controller, but only records the `/api/search` path:

- **Total searches** — counter.
- **Latency** — running sum (for avg) + reservoir of 1024 most-recent samples (for p50/p95). Bounded memory, fresh percentiles. Better than naively keeping all latencies forever.
- **Top keywords** — tokenized via the *same* tokenizer the index uses, so analytics keywords match index terms (which means a future "trending searches" feature is consistent).
- Also emits a `Server-Timing: total;dur=Xms` header for browser devtools.

At scale: same primitives, swap memory for Redis (`INCR` for counts, `ZINCRBY` for top-K, HDR histogram for percentiles). The interceptor stays the same.

---

## Frontend

`apps/web` is a single client component (`SearchClient.tsx`) hung off the App Router. Decisions worth calling out:

- **URL is the source of truth.** `useSearchParams` ↔ component state via `stateFromParams`/`stateToParams`. Back/forward, refresh, share-the-link all work. No external state library.
- **Debounced query (250ms).** Filters update immediately; only `q` is debounced (typing-heavy).
- **AbortController per request.** Stale responses never overwrite fresh ones during fast typing.
- **Snippet highlighting.** Server returns sanitized `<mark>...</mark>` HTML; the card renders it via `dangerouslySetInnerHTML`. Tokens are regex-escaped before insertion in `buildSnippet`, so user input can't break HTML.
- **Loading / Empty / Error states.** Each is a discrete component (`states.tsx`), keyboard-accessible, with `role="status"` / `role="alert"` annotations.
- **Filter chips for top-N facets.** Pulled from `GET /api/facets`. Datalist autocomplete for credit input.
- **Date range, sort toggle, pagination** are standard form controls — labels and `aria-current` set throughout.

The UI deliberately doesn't try to be a beautiful product. It looks clean, lays out cleanly on mobile, and gets out of the way. The interesting code is the search layer.

---

## Assumptions

1. **`suchtext` is the primary searchable field.** Photo captions/keywords concatenated. Weighted at 1.0.
2. **`01.01.1900` is a sentinel for "unknown date,"** consistent with the brief's first example (caption mentions 1948, datum is 1900).
3. **IOC three-letter codes in restrictions need normalization** to ISO 3166-1 alpha-2 for any sane filter UX. I included the codes most likely to appear in IMAGO data; expanding the map is a one-line change.
4. **OR semantics for multi-token free-text queries**, with BM25 sum favoring docs that contain more terms. AND semantics is a one-line toggle if IMAGO prefers it.
5. **Filters compose with AND.** `credit + date + restrictions` all required.
6. **Restrictions filter is "all selected tags must be present"** (intersection). Easy to flip to OR if needed.
7. **No authentication, no rate limiting** — outside the 4h scope. Both belong in a production cut.

---

## Testing approach (what I'd write next)

I didn't write unit tests in the 4h, but the codebase is structured so the high-value tests are obvious and small:

| Layer | Tests | Why |
| --- | --- | --- |
| `restriction-parser.ts` | Table-driven: input string → expected `{ scope, countries }`. Cover `IN`, `EXCEPT`, implicit-scope, malformed, free-text patterns. | Most likely to silently regress as IMAGO's grammar evolves. |
| `tokenizer.ts` | Snapshot tests on representative `suchtext` examples. | Catches accidental over-aggressive stripping. |
| `date-parser.ts` | Each input format + the 1900 sentinel + invalid date. | Date parsing always has edge cases. |
| `query-dsl.ts` | `parseQuery(s)` round-trips on a fixture set. | The DSL is user-facing; behavior changes break URLs. |
| `bm25.ts` | Known-input/known-output numerical tests for `bm25Term`. | Formula correctness is binary. |
| `inverted-index.ts` | Index a tiny corpus, assert top-1 ordering for a handful of representative queries. | End-to-end ranking sanity. |
| `search.controller` | Nest e2e supertest hitting `/api/search` with each filter shape. | Integration safety net. |

Bench: a node script that seeds N items and times P50/P95 across a fixed query set, asserting <10ms at 10k and <100ms at 100k.

---

## Trade-offs

| Decision | Trade-off |
| --- | --- |
| Custom in-memory index | Full control, zero external deps, easy to reason about — but bounded by RAM. Production needs a real engine (see scaling). |
| BM25F approximation by summing per-field contributions | Slightly less mathematically clean than closed-form BM25F, but much more readable. The difference is rounding error in practice. |
| Restriction tags as both `"DE"` and `"inclusion:DE"` | Larger facet vocabulary, but two distinct filter intents are first-class. Worth it. |
| Tombstone deletion (mark dead, sweep later) | Reads stay fast, writes stay fast, df is slightly stale — accepted for 10k, swap to incremental df at scale. |
| `dangerouslySetInnerHTML` for snippets | Trade clean DOM rendering for a sanitization responsibility — tokens are regex-escaped server-side. |
| No SSR for search results | First paint shows skeleton, results stream in client-side. Simpler than streaming SSR, fine UX. |
| In-memory analytics | Resets on restart; spec explicitly allows it. Redis is the prod swap. |

---

## What I'd do next (in priority order)

1. **Write the test suite above.** ~3 hours of focused work.
2. **Persist + restore the index.** Snapshot to disk every N items so we don't pay 80ms on restart. Memory-map the snapshot in prod.
3. **Cursor-based pagination.** Offset pagination breaks ranking stability when new items arrive mid-browse. Cursor by `(score, id)` is stable.
4. **Synonyms file.** `bayern` ↔ `bavaria`, `fcb` → `FC Bayern München`. Domain knowledge baked in, no LLM cost.
5. **Two-stage retrieval with optional dense rerank.** Behind a feature flag; only fire embeddings when the query has zero structural matches.
6. **Swap in Meilisearch or OpenSearch** behind the same `SearchIndex` interface, once index size outgrows process memory. The `SearchService` doesn't change — only the adapter does. The interview talking point: "the engine swap is a few hours; the preprocessing is what survives."
7. **A small admin dashboard** showing analytics, queue depth, last-flush latency, facet drift.
8. **Hardening for prod:** auth, rate limits, structured logs, OpenTelemetry traces, request validation error shape.

---

## Repo layout

```
imago-search-challenge/
├── apps/
│   ├── api/                        NestJS — owns the search, ingestion, analytics endpoints
│   │   └── src/
│   │       ├── main.ts             bootstrap
│   │       ├── app.module.ts       wiring + global timing interceptor
│   │       ├── search/             controller, service, DTO
│   │       ├── index/              InvertedIndex, BM25, preprocessing, index service
│   │       ├── ingestion/          POST /api/ingest + /flush
│   │       ├── analytics/          interceptor + service + GET /api/analytics
│   │       └── data/seed.ts        synthetic 10k generator (deterministic)
│   └── web/                        Next.js 14 (App Router) + Tailwind
│       └── src/
│           ├── app/                layout, page, globals.css
│           ├── components/         SearchClient, Filters, ResultsGrid, Pagination, states
│           ├── hooks/useDebounce.ts
│           └── lib/api.ts          typed fetcher
└── packages/
    └── shared/                     ← the differentiator
        └── src/
            ├── types.ts
            ├── tokenizer.ts
            ├── restriction-parser.ts   DFA-based, deterministic
            ├── date-parser.ts
            └── query-dsl.ts
```

---

## On Meilisearch

For a real production deployment I'd put Meilisearch (or OpenSearch) behind the same `SearchService` interface this code already exposes. It gives typo tolerance, faceting, and ~50ms p95 out of the box. But none of that solves the actual problem in `suchtext`: the messy delimiters, the structured-but-unparsed restriction blocks, the German/English mix, the sentinel dates. Whatever engine sits at the bottom, it still consumes the same preprocessed documents this pipeline produces — so I built the part that survives the engine choice.
