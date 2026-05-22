/**
 * Raw item as stored upstream — fields are German, casing inconsistent, dates as DD.MM.YYYY.
 */
export interface RawMediaItem {
  suchtext: string;
  bildnummer: string;
  fotografen: string;
  datum: string;
  hoehe: string;
  breite: string;
}

export type RestrictionScope = "inclusion" | "exclusion" | "editorial_only" | "no_internet" | "unknown";

export interface Restriction {
  raw: string;
  scope: RestrictionScope;
  countries: string[];
}

/**
 * Item after preprocessing — what the index actually stores.
 * Original fields preserved; derived fields added.
 */
export interface PreprocessedMediaItem {
  id: number;
  bildnummer: string;
  fotografen: string;
  suchtext: string;
  datum: string;
  datumIso: string | null;
  year: number | null;
  hoehe: number;
  breite: number;
  restrictions: Restriction[];
  restrictionTags: string[];
  cleanText: string;
  tokens: string[];
}

export type SortDir = "asc" | "desc";

export interface SearchFilters {
  credit?: string;
  dateFrom?: string;
  dateTo?: string;
  restrictions?: string[];
}

export interface SearchQuery {
  q?: string;
  filters?: SearchFilters;
  sort?: { field: "datum" | "relevance"; dir: SortDir };
  page?: number;
  pageSize?: number;
}

export interface SearchResultItem {
  id: number;
  bildnummer: string;
  fotografen: string;
  datum: string;
  datumIso: string | null;
  suchtext: string;
  snippet: string;
  restrictions: string[];
  score: number;
  hoehe: number;
  breite: number;
}

export interface ParsedQueryEcho {
  freeText: string;
  filters: SearchFilters;
}

export interface SearchResponse {
  items: SearchResultItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  tookMs: number;
  query: {
    raw: string;
    parsed: ParsedQueryEcho;
  };
}

export interface FacetResponse {
  credits: { value: string; count: number }[];
  restrictions: { value: string; count: number }[];
  years: { value: number; count: number }[];
}

export interface AnalyticsSummary {
  totalSearches: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  topKeywords: { keyword: string; count: number }[];
}
