import { Module } from "@nestjs/common";
import { SearchController } from "./search.controller";
import { SearchService } from "./search.service";
import { IndexModule } from "../index/index.module";

@Module({
  imports: [IndexModule],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
