import { Body, Controller, Post } from "@nestjs/common";
import type { RawMediaItem } from "@imago/shared";
import { IndexService } from "../index/index.service";

/**
 * Ingestion endpoints.
 *
 * Why two endpoints, not one:
 *   POST /api/ingest         — enqueue (returns immediately, flush happens on timer)
 *   POST /api/ingest/flush   — force flush (useful for tests and the demo "see it now" button)
 *
 * In prod the enqueue would write to a durable queue (BullMQ on Redis, or Kafka).
 * The /flush button proves the index updates without restart.
 */
@Controller("api/ingest")
export class IngestionController {
  constructor(private readonly indexService: IndexService) {}

  @Post()
  enqueue(@Body() body: RawMediaItem | RawMediaItem[]) {
    const items = Array.isArray(body) ? body : [body];
    const queued = this.indexService.enqueueMany(items);
    return { accepted: items.length, queueDepth: queued };
  }

  @Post("flush")
  flush() {
    const flushed = this.indexService.flush();
    return { flushed };
  }
}
