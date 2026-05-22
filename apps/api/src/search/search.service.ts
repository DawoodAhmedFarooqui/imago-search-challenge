import { Injectable } from "@nestjs/common";
import { tokenize, buildSnippet, parseQuery, mergeFilters } from "@imago/shared";
import type { SearchFilters, SearchResponse, SearchResultItem, SortDir } from "@imago/shared";
import { IndexService } from "../index/index.service";

interface ServiceInput {
  q?: string;
  filters: SearchFilters;
  sort: { field: "datum" | "relevance"; dir: SortDir };
  page: number;
  pageSize: number;
}

@Injectable()
export class SearchService {
  constructor(private readonly indexService: IndexService) {}

  search(input: ServiceInput): SearchResponse {
    const t0 = Date.now();
    const idx = this.indexService.getIndex();

    // Parse DSL out of the free-text input; merge with explicit query-string filters.
    const dsl = parseQuery(input.q ?? "");
    const filters = mergeFilters(dsl.filters, input.filters);
    const queryTokens = tokenize(dsl.freeText);

    const hits = idx.search(queryTokens, filters, input.sort);

    const page = Math.max(1, input.page);
    const pageSize = Math.max(1, Math.min(100, input.pageSize));
    const total = hits.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const slice = hits.slice((page - 1) * pageSize, page * pageSize);

    const items: SearchResultItem[] = slice.map((h) => ({
      id: h.doc.id,
      bildnummer: h.doc.bildnummer,
      fotografen: h.doc.fotografen,
      datum: h.doc.datum,
      datumIso: h.doc.datumIso,
      suchtext: h.doc.suchtext,
      snippet: buildSnippet(h.doc.cleanText, queryTokens),
      restrictions: h.doc.restrictionTags,
      score: Math.round(h.score * 1000) / 1000,
      hoehe: h.doc.hoehe,
      breite: h.doc.breite,
    }));

    return {
      items,
      page,
      pageSize,
      total,
      totalPages,
      tookMs: Date.now() - t0,
      query: {
        raw: input.q ?? "",
        parsed: { freeText: dsl.freeText, filters },
      },
    };
  }

  facets() {
    return this.indexService.getIndex().facets();
  }
}
