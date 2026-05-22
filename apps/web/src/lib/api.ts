import type { SearchResponse, FacetResponse, AnalyticsSummary } from "@imago/shared";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:4000";

export interface SearchParams {
  q?: string;
  credit?: string;
  dateFrom?: string;
  dateTo?: string;
  restrictions?: string[];
  sort?: "datum" | "relevance";
  dir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

function toQuery(p: SearchParams): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.credit) sp.set("credit", p.credit);
  if (p.dateFrom) sp.set("dateFrom", p.dateFrom);
  if (p.dateTo) sp.set("dateTo", p.dateTo);
  if (p.restrictions?.length) sp.set("restrictions", p.restrictions.join(","));
  if (p.sort) sp.set("sort", p.sort);
  if (p.dir) sp.set("dir", p.dir);
  if (p.page) sp.set("page", String(p.page));
  if (p.pageSize) sp.set("pageSize", String(p.pageSize));
  return sp.toString();
}

export async function fetchSearch(params: SearchParams, signal?: AbortSignal): Promise<SearchResponse> {
  const res = await fetch(`${BASE}/api/search?${toQuery(params)}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  return res.json();
}

export async function fetchFacets(signal?: AbortSignal): Promise<FacetResponse> {
  const res = await fetch(`${BASE}/api/facets`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`Facets failed: ${res.status}`);
  return res.json();
}

export async function fetchAnalytics(signal?: AbortSignal): Promise<AnalyticsSummary> {
  const res = await fetch(`${BASE}/api/analytics`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`Analytics failed: ${res.status}`);
  return res.json();
}
