"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fetchSearch, fetchFacets } from "@/lib/api";
import { useDebounce } from "@/hooks/useDebounce";
import type { SearchResponse, FacetResponse } from "@imago/shared";
import { Filters } from "./Filters";
import { ResultsGrid } from "./ResultsGrid";
import { Pagination } from "./Pagination";
import { Empty, Loading, ErrorState } from "./states";

interface UIState {
  q: string;
  credit: string;
  dateFrom: string;
  dateTo: string;
  restrictions: string[];
  sort: "relevance" | "datum";
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

const DEFAULT_STATE: UIState = {
  q: "",
  credit: "",
  dateFrom: "",
  dateTo: "",
  restrictions: [],
  sort: "relevance",
  dir: "desc",
  page: 1,
  pageSize: 20,
};

function stateFromParams(sp: URLSearchParams): UIState {
  const restrictions = sp.get("restrictions");
  return {
    q: sp.get("q") ?? "",
    credit: sp.get("credit") ?? "",
    dateFrom: sp.get("dateFrom") ?? "",
    dateTo: sp.get("dateTo") ?? "",
    restrictions: restrictions ? restrictions.split(",").filter(Boolean) : [],
    sort: (sp.get("sort") as UIState["sort"]) ?? "relevance",
    dir: (sp.get("dir") as UIState["dir"]) ?? "desc",
    page: Number(sp.get("page") ?? 1) || 1,
    pageSize: Number(sp.get("pageSize") ?? 20) || 20,
  };
}

function stateToParams(s: UIState): URLSearchParams {
  const sp = new URLSearchParams();
  if (s.q) sp.set("q", s.q);
  if (s.credit) sp.set("credit", s.credit);
  if (s.dateFrom) sp.set("dateFrom", s.dateFrom);
  if (s.dateTo) sp.set("dateTo", s.dateTo);
  if (s.restrictions.length) sp.set("restrictions", s.restrictions.join(","));
  if (s.sort !== "relevance") sp.set("sort", s.sort);
  if (s.dir !== "desc") sp.set("dir", s.dir);
  if (s.page !== 1) sp.set("page", String(s.page));
  if (s.pageSize !== 20) sp.set("pageSize", String(s.pageSize));
  return sp;
}

export function SearchClient() {
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<UIState>(() => stateFromParams(new URLSearchParams(params.toString())));

  const debouncedQ = useDebounce(state.q, 250);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [facets, setFacets] = useState<FacetResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Treat the URL as the source of truth — push when state changes (debounced for q).
  useEffect(() => {
    const next = stateToParams({ ...state, q: debouncedQ });
    const current = new URLSearchParams(params.toString());
    if (next.toString() !== current.toString()) {
      router.replace(`/?${next.toString()}`, { scroll: false });
    }
  }, [state, debouncedQ, params, router]);

  // Single AbortController per in-flight request so stale results never overwrite fresh ones.
  const ctrlRef = useRef<AbortController | null>(null);
  const runSearch = useCallback(async (s: UIState, q: string) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchSearch(
        {
          q,
          credit: s.credit || undefined,
          dateFrom: s.dateFrom || undefined,
          dateTo: s.dateTo || undefined,
          restrictions: s.restrictions.length ? s.restrictions : undefined,
          sort: s.sort,
          dir: s.dir,
          page: s.page,
          pageSize: s.pageSize,
        },
        ctrl.signal,
      );
      setData(res);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError((e as Error).message);
    } finally {
      if (ctrlRef.current === ctrl) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runSearch(state, debouncedQ);
  }, [
    debouncedQ,
    state.credit,
    state.dateFrom,
    state.dateTo,
    state.restrictions,
    state.sort,
    state.dir,
    state.page,
    state.pageSize,
    runSearch,
  ]);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchFacets(ctrl.signal).then(setFacets).catch(() => undefined);
    return () => ctrl.abort();
  }, []);

  const update = useCallback(<K extends keyof UIState>(key: K, val: UIState[K]) => {
    setState((prev) => ({ ...prev, [key]: val, page: key === "page" ? (val as number) : 1 }));
  }, []);

  const toggleRestriction = useCallback((tag: string) => {
    setState((prev) => ({
      ...prev,
      page: 1,
      restrictions: prev.restrictions.includes(tag)
        ? prev.restrictions.filter((t) => t !== tag)
        : [...prev.restrictions, tag],
    }));
  }, []);

  const clearAll = useCallback(() => setState(DEFAULT_STATE), []);

  const hasActiveFilters = useMemo(
    () => state.credit || state.dateFrom || state.dateTo || state.restrictions.length > 0,
    [state],
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_1fr]">
      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Filters
          state={state}
          facets={facets}
          onChange={update}
          onToggleRestriction={toggleRestriction}
          onClear={clearAll}
          hasActiveFilters={!!hasActiveFilters}
        />
      </aside>
      <section>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[280px]">
            <label htmlFor="q" className="sr-only">
              Search media
            </label>
            <input
              id="q"
              type="search"
              value={state.q}
              onChange={(e) => update("q", e.target.value)}
              placeholder="Search captions, photographers, or use DSL (credit:teutopress from:1995)"
              className="w-full rounded-lg border border-ink-200 bg-white px-4 py-2.5 text-sm shadow-sm placeholder:text-ink-400 focus:border-ink-900"
              autoComplete="off"
            />
            {loading && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-400">searching…</span>
            )}
          </div>
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor="sort" className="text-ink-600">
              Sort by
            </label>
            <select
              id="sort"
              value={`${state.sort}:${state.dir}`}
              onChange={(e) => {
                const [sort, dir] = e.target.value.split(":") as ["relevance" | "datum", "asc" | "desc"];
                setState((p) => ({ ...p, sort, dir, page: 1 }));
              }}
              className="rounded-md border border-ink-200 bg-white px-2 py-1.5"
            >
              <option value="relevance:desc">Relevance</option>
              <option value="datum:desc">Date — newest</option>
              <option value="datum:asc">Date — oldest</option>
            </select>
          </div>
        </div>

        <div className="mb-3 flex items-center justify-between text-xs text-ink-600">
          <div>
            {data ? (
              <>
                <span className="font-medium text-ink-900">{data.total.toLocaleString()}</span> results
                {data.tookMs >= 0 && (
                  <>
                    {" "}
                    in <span className="font-mono">{data.tookMs}ms</span>
                  </>
                )}
              </>
            ) : (
              <span className="text-ink-400">—</span>
            )}
          </div>
          {hasActiveFilters && (
            <button onClick={clearAll} className="text-ink-600 underline-offset-2 hover:underline">
              Clear filters
            </button>
          )}
        </div>

        {error ? (
          <ErrorState message={error} onRetry={() => runSearch(state, debouncedQ)} />
        ) : loading && !data ? (
          <Loading />
        ) : data && data.items.length === 0 ? (
          <Empty />
        ) : data ? (
          <>
            <ResultsGrid items={data.items} />
            <Pagination
              page={data.page}
              totalPages={data.totalPages}
              onChange={(p) => update("page", p)}
            />
          </>
        ) : (
          <Loading />
        )}
      </section>
    </div>
  );
}
