import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import type { RawMediaItem } from "@imago/shared";
import { InvertedIndex } from "./inverted-index";
import { preprocess } from "./preprocessing";
import { generateSeedData } from "../data/seed";

@Injectable()
export class IndexService implements OnModuleInit {
  private readonly logger = new Logger(IndexService.name);
  private readonly index = new InvertedIndex();

  // Pending queue for the "new items every minute" story.
  // In prod this would be Redis/BullMQ; here it's an array + setInterval flush.
  private readonly pending: RawMediaItem[] = [];
  private flushTimer?: NodeJS.Timeout;

  onModuleInit() {
    const seedSize = Number(process.env.SEED_SIZE ?? 10_000);
    const t0 = Date.now();
    const seed = generateSeedData(seedSize);
    for (const raw of seed) this.index.add(preprocess(raw));
    this.logger.log(`Indexed ${this.index.size()} items in ${Date.now() - t0}ms`);

    // Flush ingested items every 5s — bounded index lag, never blocks reads.
    this.flushTimer = setInterval(() => this.flush(), 5_000);
  }

  getIndex(): InvertedIndex {
    return this.index;
  }

  enqueue(raw: RawMediaItem): void {
    this.pending.push(raw);
  }

  enqueueMany(raws: RawMediaItem[]): number {
    this.pending.push(...raws);
    return this.pending.length;
  }

  /** Drain the pending queue into the index. Called by the timer or manually for tests. */
  flush(): number {
    if (this.pending.length === 0) return 0;
    const batch = this.pending.splice(0);
    const t0 = Date.now();
    for (const raw of batch) this.index.add(preprocess(raw));
    this.logger.log(`Flushed ${batch.length} new items in ${Date.now() - t0}ms (total: ${this.index.size()})`);
    return batch.length;
  }
}
