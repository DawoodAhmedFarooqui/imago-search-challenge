import { Controller, Get, Query } from "@nestjs/common";
import { SearchService } from "./search.service";
import { SearchQueryDto } from "./dto";

@Controller()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get("api/search")
  search(@Query() dto: SearchQueryDto) {
    return this.searchService.search({
      q: dto.q,
      filters: {
        credit: dto.credit,
        dateFrom: dto.dateFrom,
        dateTo: dto.dateTo,
        restrictions: dto.restrictions,
      },
      sort: {
        field: dto.sort ?? "relevance",
        dir: dto.dir ?? "desc",
      },
      page: dto.page ?? 1,
      pageSize: dto.pageSize ?? 20,
    });
  }

  @Get("api/facets")
  facets() {
    return this.searchService.facets();
  }
}
