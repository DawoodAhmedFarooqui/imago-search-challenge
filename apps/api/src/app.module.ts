import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { IndexModule } from "./index/index.module";
import { SearchModule } from "./search/search.module";
import { IngestionModule } from "./ingestion/ingestion.module";
import { AnalyticsModule } from "./analytics/analytics.module";
import { TimingInterceptor } from "./analytics/timing.interceptor";

@Module({
  imports: [IndexModule, SearchModule, IngestionModule, AnalyticsModule],
  providers: [{ provide: APP_INTERCEPTOR, useClass: TimingInterceptor }],
})
export class AppModule {}
