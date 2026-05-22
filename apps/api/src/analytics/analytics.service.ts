import { Injectable } from "@nestjs/common";
import { tokenize } from "@imago/shared";
import type { AnalyticsSummary } from "@imago/shared";

/**
 * In-memory analytics: search count, latency histogram, top keywords.
 *
 * Why in-memory only: spec explicitly allows it ("implement in-memory for the demo").
 * In prod we'd swap to Redis sorted sets (ZINCRBY for top-K, hash for percentiles)
 * — see README scaling section.
 *
 * Percentiles via reservoir of recent samples (size 1024). Cheap, bounded memory,
 * gives a reasonable p50/p95 for the last ~1k requests rather than all time.
 */
@Injectable()
export class AnalyticsService {
  private totalSearches = 0;
  private latencySamples: number[] = [];
  private keywordCounts = new Map<string, number>();
  private latencySumMs = 0;

  recordSearch(query: string, latencyMs: number): void {
    this.totalSearches++;
    this.latencySumMs += latencyMs;
    this.latencySamples.push(latencyMs);
    if (this.latencySamples.length > 1024) this.latencySamples.shift();

    // Token-level counting handles "michael jackson" -> ["michael", "jackson"].
    // Filter operators are noise; tokenize strips them naturally because of `:`.
    const tokens = tokenize(query, { minLength: 3 });
    for (const t of tokens) {
      this.keywordCounts.set(t, (this.keywordCounts.get(t) ?? 0) + 1);
    }
  }

  summary(): AnalyticsSummary {
    const sorted = [...this.latencySamples].sort((a, b) => a - b);
    const top = [...this.keywordCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([keyword, count]) => ({ keyword, count }));

    return {
      totalSearches: this.totalSearches,
      avgLatencyMs: this.totalSearches ? this.latencySumMs / this.totalSearches : 0,
      p50LatencyMs: percentile(sorted, 0.5),
      p95LatencyMs: percentile(sorted, 0.95),
      topKeywords: top,
    };
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx]!;
}
