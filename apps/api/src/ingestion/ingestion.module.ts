import { Module } from "@nestjs/common";
import { IngestionController } from "./ingestion.controller";
import { IndexModule } from "../index/index.module";

@Module({
  imports: [IndexModule],
  controllers: [IngestionController],
})
export class IngestionModule {}
