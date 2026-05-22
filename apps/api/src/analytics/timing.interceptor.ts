import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { Observable, tap } from "rxjs";
import type { Request } from "express";
import { AnalyticsService } from "./analytics.service";

/**
 * Cross-cutting timing: only tracks /api/search requests. Anything else flows through.
 * The Server-Timing header is set for browser devtools visibility.
 */
@Injectable()
export class TimingInterceptor implements NestInterceptor {
  constructor(private readonly analytics: AnalyticsService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = ctx.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse();
    const isSearch = req.path === "/api/search";
    const t0 = Date.now();

    return next.handle().pipe(
      tap(() => {
        const dt = Date.now() - t0;
        if (isSearch) {
          const q = typeof req.query?.q === "string" ? req.query.q : "";
          this.analytics.recordSearch(q, dt);
        }
        try {
          res.setHeader?.("Server-Timing", `total;dur=${dt}`);
        } catch {
          // ignore — header may be locked if streaming
        }
      }),
    );
  }
}
